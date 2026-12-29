import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { persistDb, queryAll, queryOne, runSql } from './chessDb.ts';
import { makeId } from './auth.ts';
import type { AcademyUser, SubscriptionPlanDef } from '../chess/types.ts';

interface PaymentAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface PaymentRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, user: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

interface CouponCalcResult {
  valid: boolean;
  code: string;
  source: 'coupons' | 'discount_codes';
  label: string;
  discountCents: number;
  finalCents: number;
}

function getStripeKey(): string | null {
  const k = (process.env['STRIPE_SECRET_KEY'] || '').trim();
  return k.length > 10 ? k : null;
}

function loadActivePlans(): SubscriptionPlanDef[] {
  return queryAll<Record<string, unknown>>(
    'SELECT * FROM subscription_plans WHERE active = 1 ORDER BY price_cents ASC'
  ).map((p) => {
    let features: string[] = [];
    try {
      features = JSON.parse(String(p.features_json || '[]')) as string[];
    } catch {
      features = [];
    }
    return {
      id: String(p.id),
      name: String(p.name),
      interval: p.interval as SubscriptionPlanDef['interval'],
      priceCents: Number(p.price_cents || 0),
      trialDays: Number(p.trial_days || 0),
      features,
      active: Boolean(p.active),
      updatedAt: String(p.updated_at || ''),
    };
  });
}

function calculateCouponDiscount(
  rawCode: string | undefined,
  subtotalCents: number
): { ok: true; result: CouponCalcResult | null } | { ok: false; error: string } {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { ok: true, result: null };

  // Check primary coupons table first
  const legacy = queryOne<{
    code: string;
    discount_pct: number;
    max_uses: number;
    used_count: number;
    expires_at: string | null;
    active: number;
  }>('SELECT * FROM coupons WHERE UPPER(code) = ?', [code]);

  if (legacy) {
    if (!legacy.active) return { ok: false, error: 'That coupon code is no longer active.' };
    if (legacy.used_count >= legacy.max_uses) return { ok: false, error: 'That coupon has reached its usage limit.' };
    if (legacy.expires_at && new Date(legacy.expires_at).getTime() < Date.now()) {
      return { ok: false, error: 'That coupon code has expired.' };
    }
    const discountCents = Math.min(subtotalCents, Math.round((subtotalCents * legacy.discount_pct) / 100));
    return {
      ok: true,
      result: {
        valid: true,
        code: legacy.code,
        source: 'coupons',
        label: `${legacy.discount_pct}% off`,
        discountCents,
        finalCents: Math.max(0, subtotalCents - discountCents),
      },
    };
  }

  // Check enterprise discount_codes table as well
  try {
    const disc = queryOne<{
      id: string;
      code: string;
      discount_type: string;
      discount_value: number;
      applies_to: string;
      max_uses: number;
      used_count: number;
      expires_at: string | null;
      active: number;
    }>('SELECT * FROM discount_codes WHERE UPPER(code) = ?', [code]);

    if (disc) {
      if (!disc.active) return { ok: false, error: 'That promo code is inactive.' };
      if (disc.max_uses > 0 && disc.used_count >= disc.max_uses) {
        return { ok: false, error: 'That promo code has reached its usage limit.' };
      }
      if (disc.expires_at && new Date(disc.expires_at).getTime() < Date.now()) {
        return { ok: false, error: 'That promo code has expired.' };
      }
      const isPercent = disc.discount_type === 'percent' || disc.discount_type === 'percentage';
      const discountCents = isPercent
        ? Math.min(subtotalCents, Math.round((subtotalCents * disc.discount_value) / 100))
        : Math.min(subtotalCents, Math.round(disc.discount_value * 100));
      return {
        ok: true,
        result: {
          valid: true,
          code: disc.code,
          source: 'discount_codes',
          label: isPercent ? `${disc.discount_value}% off` : `$${Number(disc.discount_value).toFixed(2)} off`,
          discountCents,
          finalCents: Math.max(0, subtotalCents - discountCents),
        },
      };
    }
  } catch {
    // discount_codes table optional
  }

  return { ok: false, error: 'Promo code not found. Check spelling and try again.' };
}

function getSafeOrigin(req: Request): string {
  const configured = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  return `${proto === 'https' ? 'https' : 'http'}://${host}`;
}

export function createPaymentRouter(deps: PaymentRouterDeps): Router {
  const router = Router();
  const { requireAuth, loadUserState, saveUserStateToDb } = deps;

  // Public payment config & live plans from DB (never exposes secret keys)
  router.get('/api/payments/config', (_req, res) => {
    const stripeReady = Boolean(getStripeKey());
    res.json({
      mode: stripeReady ? 'stripe' : 'sandbox',
      currency: 'usd',
      plans: loadActivePlans(),
    });
  });

  // Preview coupon / discount math server-side
  router.post('/api/payments/coupon/preview', requireAuth, (req: PaymentAuthedRequest, res) => {
    const schema = z.object({
      planId: z.enum(['monthly', 'annual']),
      couponCode: z.string().trim().min(1).max(32),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid plan and promo code.' });
      return;
    }
    const plan = loadActivePlans().find((p) => p.id === parsed.data.planId);
    if (!plan) {
      res.status(404).json({ error: 'Selected plan is unavailable.' });
      return;
    }
    const check = calculateCouponDiscount(parsed.data.couponCode, plan.priceCents);
    if (!check.ok || !check.result) {
      res.status(400).json({ error: check.ok ? 'Invalid promo code.' : check.error });
      return;
    }
    res.json({
      valid: true,
      code: check.result.code,
      label: check.result.label,
      subtotalCents: plan.priceCents,
      discountCents: check.result.discountCents,
      totalCents: check.result.finalCents,
    });
  });

  // Create a real server-side checkout session (Stripe Checkout if configured, else Sandbox Checkout)
  router.post('/api/payments/checkout/session', requireAuth, async (req: PaymentAuthedRequest, res) => {
    const schema = z.object({
      planId: z.enum(['monthly', 'annual']),
      couponCode: z.string().trim().max(32).optional(),
      billingName: z.string().trim().min(1).max(120).optional(),
      billingEmail: z.string().trim().email().max(160).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please choose a valid plan and enter a valid billing email.' });
      return;
    }

    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const plan = loadActivePlans().find((p) => p.id === parsed.data.planId);
    if (!plan) {
      res.status(404).json({ error: 'That subscription plan is currently unavailable.' });
      return;
    }

    const couponCheck = calculateCouponDiscount(parsed.data.couponCode, plan.priceCents);
    if (!couponCheck.ok) {
      res.status(400).json({ error: couponCheck.error });
      return;
    }
    const applied = couponCheck.result;
    const finalCents = applied ? applied.finalCents : plan.priceCents;
    const discountCents = applied ? applied.discountCents : 0;
    const sessionId = makeId('cs');
    const now = new Date().toISOString();
    const billingName = parsed.data.billingName || user.name;
    const billingEmail = parsed.data.billingEmail || user.email;
    const stripeKey = getStripeKey();

    if (stripeKey) {
      try {
        const origin = getSafeOrigin(req);
        const params = new URLSearchParams();
        params.set('mode', 'subscription');
        params.set('success_url', `${origin}/?checkout_session_id=${encodeURIComponent(sessionId)}&status=success`);
        params.set('cancel_url', `${origin}/?checkout_status=cancelled`);
        params.set('customer_email', billingEmail);
        params.set('client_reference_id', req.userId!);
        params.set('line_items[0][quantity]', '1');
        params.set('line_items[0][price_data][currency]', 'usd');
        params.set('line_items[0][price_data][product_data][name]', plan.name);
        params.set('line_items[0][price_data][product_data][description]', plan.features.slice(0, 2).join(' · ') || 'Gambit Academy Pro');
        params.set('line_items[0][price_data][unit_amount]', String(Math.max(50, finalCents)));
        params.set('line_items[0][price_data][recurring][interval]', plan.interval === 'annual' ? 'year' : 'month');
        if (plan.trialDays > 0) {
          params.set('subscription_data[trial_period_days]', String(plan.trialDays));
        }

        const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
        const stripeData = (await stripeResp.json()) as { id?: string; url?: string; error?: { message?: string } };
        if (!stripeResp.ok || !stripeData.id || !stripeData.url || !stripeData.url.startsWith('https://')) {
          res.status(502).json({ error: stripeData.error?.message || 'Unable to start Stripe Checkout right now.' });
          return;
        }

        runSql(
          `INSERT INTO checkout_sessions (id, user_id, plan_id, provider, provider_session_id, amount_cents, original_amount_cents, discount_cents, coupon_code, coupon_source, currency, billing_name, billing_email, status, created_at)
           VALUES (?, ?, ?, 'stripe', ?, ?, ?, ?, ?, ?, 'usd', ?, ?, 'pending', ?)`,
          [
            sessionId,
            req.userId!,
            plan.id,
            stripeData.id,
            finalCents,
            plan.priceCents,
            discountCents,
            applied?.code ?? null,
            applied?.source ?? null,
            billingName,
            billingEmail,
            now,
          ]
        );
        persistDb();
        res.status(201).json({
          sessionId,
          mode: 'stripe',
          checkoutUrl: stripeData.url,
          amountCents: finalCents,
          originalAmountCents: plan.priceCents,
          discountCents,
          couponCode: applied?.code ?? null,
          plan,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Payment gateway could not be reached. Please try again.' });
        return;
      }
    }

    // Preview Sandbox Mode (no real card charged, server-authoritative receipt & DB activation)
    runSql(
      `INSERT INTO checkout_sessions (id, user_id, plan_id, provider, provider_session_id, amount_cents, original_amount_cents, discount_cents, coupon_code, coupon_source, currency, billing_name, billing_email, status, created_at)
       VALUES (?, ?, ?, 'sandbox', NULL, ?, ?, ?, ?, ?, 'usd', ?, ?, 'pending', ?)`,
      [
        sessionId,
        req.userId!,
        plan.id,
        finalCents,
        plan.priceCents,
        discountCents,
        applied?.code ?? null,
        applied?.source ?? null,
        billingName,
        billingEmail,
        now,
      ]
    );
    persistDb();
    res.status(201).json({
      sessionId,
      mode: 'sandbox',
      checkoutUrl: null,
      amountCents: finalCents,
      originalAmountCents: plan.priceCents,
      discountCents,
      couponCode: applied?.code ?? null,
      plan,
    });
  });

  // Finalize and verify a checkout session strictly server-side
  router.post('/api/payments/checkout/complete', requireAuth, async (req: PaymentAuthedRequest, res) => {
    const schema = z.object({
      sessionId: z.string().trim().min(3).max(80),
      confirmSandbox: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checkout session.' });
      return;
    }

    const session = queryOne<{
      id: string;
      user_id: string;
      plan_id: string;
      provider: string;
      provider_session_id: string | null;
      amount_cents: number;
      original_amount_cents: number;
      discount_cents: number;
      coupon_code: string | null;
      coupon_source: string | null;
      status: string;
      completed_at: string | null;
    }>('SELECT * FROM checkout_sessions WHERE id = ?', [parsed.data.sessionId]);

    if (!session || session.user_id !== req.userId!) {
      res.status(404).json({ error: 'Checkout session not found.' });
      return;
    }
    if (session.status === 'completed') {
      const existingUser = loadUserState(req.userId!);
      const plan = loadActivePlans().find((p) => p.id === session.plan_id);
      res.json({
        user: existingUser,
        receipt: {
          sessionId: session.id,
          provider: session.provider,
          planName: plan?.name || session.plan_id,
          interval: session.plan_id,
          amountCents: session.amount_cents,
          originalAmountCents: session.original_amount_cents,
          discountCents: session.discount_cents,
          couponCode: session.coupon_code,
          trialDays: plan?.trialDays || 0,
          renewsAt: existingUser?.subscriptionEndsAt || null,
          completedAt: session.completed_at,
        },
      });
      return;
    }

    if (session.provider === 'stripe') {
      const stripeKey = getStripeKey();
      if (!stripeKey || !session.provider_session_id) {
        res.status(400).json({ error: 'Stripe verification is unavailable.' });
        return;
      }
      try {
        const resp = await fetch(
          `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(session.provider_session_id)}`,
          { headers: { Authorization: `Bearer ${stripeKey}` } }
        );
        const sData = (await resp.json()) as { payment_status?: string; status?: string };
        if (!resp.ok || (sData.payment_status !== 'paid' && sData.payment_status !== 'no_payment_required' && sData.status !== 'complete')) {
          res.status(402).json({ error: 'Payment has not completed yet. Please finish checkout on Stripe.' });
          return;
        }
      } catch {
        res.status(502).json({ error: 'Could not verify payment status with Stripe.' });
        return;
      }
    } else if (!parsed.data.confirmSandbox) {
      res.status(400).json({ error: 'Please confirm your checkout order to continue.' });
      return;
    }

    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const plan = loadActivePlans().find((p) => p.id === session.plan_id);
    const now = new Date().toISOString();
    const baseDays = session.plan_id === 'annual' ? 365 : 30;
    const trialDays = plan?.trialDays || 0;
    const renewsAt = new Date(Date.now() + (baseDays + trialDays) * 86400000).toISOString();

    runSql(
      "UPDATE checkout_sessions SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'pending'",
      [now, session.id]
    );

    if (session.coupon_code) {
      if (session.coupon_source === 'discount_codes') {
        try {
          runSql('UPDATE discount_codes SET used_count = used_count + 1 WHERE UPPER(code) = ?', [
            session.coupon_code.toUpperCase(),
          ]);
        } catch {
          // ignore
        }
      } else {
        runSql('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = ?', [
          session.coupon_code.toUpperCase(),
        ]);
      }
    }

    user.subscription = 'premium';
    user.subscriptionPlan = session.plan_id === 'annual' ? 'annual' : 'monthly';
    user.subscriptionEndsAt = renewsAt;

    const userRow = queryOne<{ referred_by: string | null }>('SELECT referred_by FROM academy_users WHERE id = ?', [
      req.userId!,
    ]);
    runSql(
      'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)',
      [
        makeId('bev'),
        req.userId!,
        session.plan_id,
        trialDays > 0 ? 'trial_started' : 'subscription_new',
        session.amount_cents,
        userRow?.referred_by ?? null,
        now,
      ]
    );

    const saved = saveUserStateToDb(req.userId!, user, req.userRole || 'learner');
    persistDb();

    res.json({
      user: saved,
      receipt: {
        sessionId: session.id,
        provider: session.provider,
        planName: plan?.name || session.plan_id,
        interval: session.plan_id,
        amountCents: session.amount_cents,
        originalAmountCents: session.original_amount_cents,
        discountCents: session.discount_cents,
        couponCode: session.coupon_code,
        trialDays,
        renewsAt,
        completedAt: now,
      },
    });
  });

  // Cancel active subscription
  router.post('/api/payments/cancel', requireAuth, (req: PaymentAuthedRequest, res) => {
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const wasPremium = user.subscription === 'premium';
    const prevPlan = user.subscriptionPlan || 'monthly';
    user.subscription = 'free';
    user.subscriptionPlan = null;
    user.subscriptionEndsAt = null;
    if (wasPremium) {
      const userRow = queryOne<{ referred_by: string | null }>('SELECT referred_by FROM academy_users WHERE id = ?', [
        req.userId!,
      ]);
      runSql(
        'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, 0, ?, ?)',
        [makeId('bev'), req.userId!, prevPlan, 'cancellation', userRow?.referred_by ?? null, new Date().toISOString()]
      );
    }
    const saved = saveUserStateToDb(req.userId!, user, req.userRole || 'learner');
    persistDb();
    res.json({ user: saved });
  });

  // Current user's own payment receipts
  router.get('/api/payments/history', requireAuth, (req: PaymentAuthedRequest, res) => {
    const receipts = queryAll<Record<string, unknown>>(
      `SELECT id, plan_id, provider, amount_cents, original_amount_cents, discount_cents, coupon_code, status, created_at, completed_at
       FROM checkout_sessions
       WHERE user_id = ? AND status = 'completed'
       ORDER BY completed_at DESC
       LIMIT 20`,
      [req.userId!]
    );
    res.json({ receipts });
  });

  return router;
}
