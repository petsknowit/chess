import 'dotenv/config';
import fs from 'fs';
import express, { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_ACHIEVEMENTS,
  DEFAULT_AI_SETTINGS,
  getAllOpenings,
  getSetting,
  initChessDb,
  makeDefaultUserState,
  queryAll,
  queryOne,
  runSql,
  writeAuditLog,
} from './src/server/chessDb.ts';
import { createAcademyExtensionRouter } from './src/server/adminRoutes.ts';
import { createMasterAdminRouter } from './src/server/masterAdminRoutes.ts';
import { createStudioAiRouter } from './src/server/studioAiRoutes.ts';
import { createEnterpriseAdminRouter, createSimpleRateLimiter } from './src/server/enterpriseAdminRoutes.ts';
import { createPaymentRouter } from './src/server/paymentRoutes.ts';
import { createAdminPowerRouter } from './src/server/adminPowerRoutes.ts';
import { createFeatureUnlockRouter } from './src/server/featureUnlockRoutes.ts';
import { createOpeningBreakdownRouter } from './src/server/openingBreakdownRoutes.ts';
import { createOpeningEntitlementRouter } from './src/server/openingEntitlementRoutes.ts';
import { createAppearanceRouter } from './src/server/appearanceRoutes.ts';
import { initPhase1Db } from './src/server/phase1Db.ts';
import { createPhase1Router } from './src/server/phase1Routes.ts';
import { initPhase2Db } from './src/server/phase2Db.ts';
import { createPhase2Router } from './src/server/phase2Routes.ts';
import { initPhase3Db } from './src/server/phase3Db.ts';
import { createPhase3Router } from './src/server/phase3Routes.ts';
import { createAdventureControlRouter } from './src/server/adventureControlRoutes.ts';
import { initAdventureOpsDb } from './src/server/adventureOpsDb.ts';
import { createAdventureOpsRouter } from './src/server/adventureOpsRoutes.ts';
import compression from 'compression';
import { initStorageAuditDb, recordApiLatency } from './src/server/storageAuditService.ts';
import { createStorageAdminRouter } from './src/server/storageAdminRoutes.ts';
import { initPhase4Db } from './src/server/phase4Db.ts';
import { createPhase4Router } from './src/server/phase4Routes.ts';
import { createPhase5Router } from './src/server/phase5Routes.ts';
import { injectSeoIntoHtml, noIndexPrivateHeaders, seoRedirectMiddleware } from './src/server/seoMiddleware.ts';
import { generateSessionToken, hashPassword, makeId, verifyPassword } from './src/server/auth.ts';
import {
  OAUTH_NONCE_COOKIE,
  SESSION_COOKIE,
  consumeOAuthState,
  createOAuthState,
  decodeJwtPayload,
  findOrCreateOAuthUser,
  getRedirectUri,
  isAllowedRequestOrigin,
  isAppleConfigured,
  isGoogleConfigured,
  isOwnerAdminEmail,
  renderOAuthCallbackHtml,
  signAppleClientSecret,
  validateIdTokenClaims,
} from './src/server/oauthHelpers.ts';
import { isFirebaseVerifyReady, verifyFirebaseUserIdToken } from './src/server/firebaseAuth.ts';
import { roomsManager } from './src/server/rooms.ts';
import { validateMoves } from './src/chess/openings.ts';
import { getRankForXp } from './src/chess/ranks.ts';
import type { AcademyUser, AiCoachSettings, FriendChallenge, LeaderboardEntry, Opening } from './src/chess/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  token?: string;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function createSession(userId: string): string {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  runSql('INSERT INTO academy_sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [token, userId, expiresAt]);
  return token;
}

function getRequestToken(req: Request): string | null {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.trim()) return cookieToken.trim();
  return null;
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 1000 * 60 * 60 * 24 * 14,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
}

function loadUserState(userId: string): AcademyUser | null {
  const row = queryOne<{ state_json: string; role: string; email: string; name: string; auth_provider: string | null }>(
    'SELECT state_json, role, email, name, auth_provider FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!row) return null;
  const parsed = JSON.parse(row.state_json) as AcademyUser;
  parsed.role = row.role === 'admin' ? 'admin' : 'learner';
  parsed.email = row.email;
  parsed.name = row.name;
  parsed.authProvider =
    row.auth_provider === 'google' || row.auth_provider === 'apple' ? row.auth_provider : 'email';
  const existingAchMap = new Map((parsed.achievements || []).map((a) => [a.id, a]));
  for (const defAch of DEFAULT_ACHIEVEMENTS) {
    if (!existingAchMap.has(defAch.id)) {
      existingAchMap.set(defAch.id, { ...defAch });
    }
  }
  parsed.achievements = Array.from(existingAchMap.values());
  return parsed;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const bearer = getBearerToken(req);
  const token = bearer || getRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const isMutation = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
  if (!bearer && isMutation && !isAllowedRequestOrigin(req.headers.origin, req.headers.host)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return;
  }
  const session = queryOne<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
    [token]
  );
  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Session expired' });
    return;
  }
  const userRow = queryOne<{ role: string; status: string; ban_reason: string | null }>(
    'SELECT role, status, ban_reason FROM academy_users WHERE id = ?',
    [session.user_id]
  );
  if (!userRow) {
    res.status(401).json({ error: 'User not found' });
    return;
  }
  if (userRow.status && userRow.status !== 'active') {
    res.status(403).json({ error: userRow.ban_reason ? `Account ${userRow.status}: ${userRow.ban_reason}` : `Account is ${userRow.status}.` });
    return;
  }
  req.userId = session.user_id;
  req.userRole = userRow.role === 'admin' ? 'admin' : 'learner';
  req.token = token;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    next();
  });
}

function recordLoginEvent(email: string, outcome: 'success' | 'failed', provider: string, req: Request): void {
  try {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 64);
    const ua = String(req.headers['user-agent'] || '').slice(0, 180);
    runSql(
      'INSERT INTO admin_login_events (id, email, outcome, provider, ip_hint, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [makeId('lgn'), email.slice(0, 120), outcome, provider.slice(0, 32), ip, ua, new Date().toISOString()]
    );
  } catch {
    // non-fatal audit logging
  }
}

function computeSummaryMetrics(user: AcademyUser) {
  const masteryValues = Object.values(user.mastery || {});
  const openingsMastered = masteryValues.filter((m) => m.masteryScore >= 85).length;
  const totalChallenges = (user.challengeStats?.correct || 0) + (user.challengeStats?.incorrect || 0);
  const puzzleAccuracy =
    totalChallenges > 0 ? Math.round(((user.challengeStats?.correct || 0) / totalChallenges) * 100) : 0;
  return { openingsMastered, puzzleAccuracy };
}

function saveUserStateToDb(userId: string, state: AcademyUser, authoritativeRole: 'learner' | 'admin'): AcademyUser {
  const existingRow = queryOne<{ xp: number; streak_days: number }>('SELECT xp, streak_days FROM academy_users WHERE id = ?', [userId]);
  const safeState: AcademyUser = {
    ...state,
    id: userId,
    role: authoritativeRole,
    xp: Math.max(existingRow?.xp || 0, Math.round(state.xp || 0)),
    streakDays: Math.max(existingRow?.streak_days || 0, Math.round(state.streakDays || 0)),
  };
  const { openingsMastered, puzzleAccuracy } = computeSummaryMetrics(safeState);
  const now = new Date().toISOString();
  runSql(
    `UPDATE academy_users
     SET name = ?, xp = ?, streak_days = ?, openings_mastered = ?, puzzle_accuracy = ?, public_profile = ?, state_json = ?, updated_at = ?
     WHERE id = ?`,
    [
      safeState.name.slice(0, 80),
      safeState.xp,
      safeState.streakDays,
      openingsMastered,
      puzzleAccuracy,
      safeState.publicProfile ? 1 : 0,
      JSON.stringify(safeState),
      now,
      userId,
    ]
  );
  return safeState;
}

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(128),
  referralCode: z.string().trim().max(24).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const subscriptionSchema = z.object({
  plan: z.enum(['free', 'monthly', 'annual']),
  couponCode: z.string().trim().max(24).optional(),
});

const challengeSchema = z.object({
  openingId: z.string().min(1).max(80),
  openingName: z.string().min(1).max(120),
  mode: z.enum(['speed_run', 'identify_opening', 'accuracy_duel', 'memory_sequence']),
  targetScore: z.number().min(0).max(100),
});

const coachSchema = z.object({
  question: z.string().trim().min(2).max(600),
  fen: z.string().trim().min(10).max(120),
  moves: z.array(z.string().max(16)).max(160),
  openingName: z.string().max(120).optional(),
  evalCp: z.number().optional(),
  bestMove: z.string().max(16).nullable().optional(),
  legalMoves: z.array(z.string().max(16)).max(120),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1500),
      })
    )
    .max(16)
    .optional(),
});

const adminCreateOpeningSchema = z.object({
  name: z.string().trim().min(2).max(100),
  eco: z.string().trim().min(2).max(16),
  side: z.enum(['White', 'Black']),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  summary: z.string().trim().min(10).max(500),
  published: z.boolean().default(false),
  variationName: z.string().trim().min(2).max(100),
  movesCsv: z.string().trim().min(2).max(400),
  explanation: z.string().trim().min(6).max(500),
});

const createRoomSchema = z.object({
  name: z.string().trim().min(1).max(60).optional().default(''),
  colorChoice: z.enum(['w', 'b', 'random']).default('random'),
  timeControl: z.enum(['untimed', 'blitz_3_2', 'blitz_5_0', 'rapid_10_0', 'rapid_15_10']).default('rapid_10_0'),
  isPrivate: z.boolean().default(false),
  clientId: z.string().trim().min(4).max(80).optional(),
});

async function startServer() {
  await initChessDb();
  initPhase1Db();
  initPhase2Db();
  initPhase3Db();
  initPhase4Db();

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        if (req.headers['x-no-compression']) return false;
        return compression.filter(req, res);
      },
    })
  );
  app.use((req, res, next) => {
    const start = process.hrtime();
    res.on('finish', () => {
      const diff = process.hrtime(start);
      const ms = diff[0] * 1e3 + diff[1] * 1e-6;
      if (req.path.startsWith('/api/')) {
        recordApiLatency(req.path, ms, res.statusCode);
      }
    });
    next();
  });
  app.use(cookieParser());
  app.use(noIndexPrivateHeaders);
  app.use(seoRedirectMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false }));

  // Cloud Run readiness & liveness probes with memory diagnostics
  app.get(['/api/health', '/healthz'], (_req, res) => {
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      app: 'Gambit Academy',
      status: 'healthy',
      uptimeSec: Math.floor(process.uptime()),
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
      },
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
    });
  });

  // Strict auth provider availability (booleans/modes only — never expose secrets)
  app.get('/api/auth/providers', (_req, res) => {
    const firebaseReady = isFirebaseVerifyReady();
    const googleOAuth = isGoogleConfigured();
    const appleOAuth = isAppleConfigured();
    res.json({
      google: firebaseReady || googleOAuth,
      apple: appleOAuth || firebaseReady,
      googleMode: firebaseReady ? 'firebase' : googleOAuth ? 'oauth' : 'none',
      appleMode: appleOAuth ? 'oauth' : firebaseReady ? 'firebase' : 'none',
    });
  });

  // Verify Firebase Auth ID token (Google & Apple popup sign-in — no IAM required)
  const firebaseAuthSchema = z.object({
    idToken: z.string().min(20).max(8192),
  });

  app.post('/api/auth/firebase', async (req, res) => {
    const parsed = firebaseAuthSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing sign-in identity token.' });
      return;
    }
    if (!isFirebaseVerifyReady()) {
      res.status(400).json({ error: 'Firebase Authentication is not configured on the server.' });
      return;
    }
    try {
      const identity = await verifyFirebaseUserIdToken(parsed.data.idToken);
      const { userId } = findOrCreateOAuthUser(
        identity.provider,
        identity.uid,
        identity.email,
        identity.name
      );
      const user = loadUserState(userId);
      if (!user) {
        res.status(404).json({ error: 'Could not load user profile.' });
        return;
      }
      const token = createSession(userId);
      setSessionCookie(res, token);
      recordLoginEvent(identity.email, 'success', identity.provider, req);
      res.json({ token, user });
    } catch (err) {
      recordLoginEvent('firebase-user', 'failed', 'firebase', req);
      const message = err instanceof Error ? err.message : 'Unable to verify sign-in token.';
      res.status(401).json({ error: message });
    }
  });

  // Session restoration (reads HttpOnly session cookie or Authorization Bearer header)
  app.get('/api/auth/session', (req, res) => {
    const token = getRequestToken(req);
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const session = queryOne<{ user_id: string; expires_at: string }>(
      'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
      [token]
    );
    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      clearSessionCookie(res);
      res.json({ authenticated: false });
      return;
    }
    const statusRow = queryOne<{ status: string }>('SELECT status FROM academy_users WHERE id = ?', [session.user_id]);
    if (!statusRow || (statusRow.status && statusRow.status !== 'active')) {
      clearSessionCookie(res);
      res.json({ authenticated: false });
      return;
    }
    const user = loadUserState(session.user_id);
    if (!user) {
      clearSessionCookie(res);
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, token, user });
  });

  // Google OAuth 2.0 popup flow
  app.get('/api/auth/google/url', (_req, res) => {
    if (!isGoogleConfigured()) {
      res.status(400).json({
        error: 'Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce } = createOAuthState('google');
    res.cookie(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 10 * 60 * 1000,
      path: '/auth/google/callback',
    });
    const params = new URLSearchParams({
      client_id: (process.env['GOOGLE_CLIENT_ID'] || '').trim(),
      redirect_uri: getRedirectUri('/auth/google/callback'),
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });
    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
  });

  app.get(['/auth/google/callback', '/auth/google/callback/'], async (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const clearNonce = () =>
      res.clearCookie(OAUTH_NONCE_COOKIE, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/auth/google/callback',
      });

    try {
      const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
      if (errorParam) {
        clearNonce();
        res.status(400).send(renderOAuthCallbackHtml(false, 'Google sign-in was cancelled or denied.'));
        return;
      }

      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const nonceCookie = typeof req.cookies?.[OAUTH_NONCE_COOKIE] === 'string' ? req.cookies[OAUTH_NONCE_COOKIE] : '';
      clearNonce();

      if (!code || !consumeOAuthState(state, nonceCookie, 'google')) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Invalid or expired sign-in state. Please try again.'));
        return;
      }

      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: (process.env['GOOGLE_CLIENT_ID'] || '').trim(),
          client_secret: (process.env['GOOGLE_CLIENT_SECRET'] || '').trim(),
          redirect_uri: getRedirectUri('/auth/google/callback'),
          grant_type: 'authorization_code',
        }),
      });

      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        id_token?: string;
        error?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Could not exchange Google authorization code.'));
        return;
      }

      if (tokenData.id_token) {
        const claims = decodeJwtPayload(tokenData.id_token);
        const valid =
          claims &&
          validateIdTokenClaims(
            claims,
            ['https://accounts.google.com', 'accounts.google.com'],
            (process.env['GOOGLE_CLIENT_ID'] || '').trim()
          );
        if (!valid) {
          res.status(400).send(renderOAuthCallbackHtml(false, 'Google identity token verification failed.'));
          return;
        }
      }

      const userInfoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await userInfoResp.json().catch(() => ({}))) as {
        sub?: string;
        email?: string;
        name?: string;
      };

      if (!userInfoResp.ok || !profile.sub || !profile.email) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Could not read Google account profile.'));
        return;
      }

      const { userId } = findOrCreateOAuthUser('google', profile.sub, profile.email, profile.name || profile.email);
      const sessionToken = createSession(userId);
      setSessionCookie(res, sessionToken);
      res.status(200).send(renderOAuthCallbackHtml(true));
    } catch (err) {
      clearNonce();
      res
        .status(500)
        .send(renderOAuthCallbackHtml(false, err instanceof Error ? err.message : 'Google sign-in failed.'));
    }
  });

  // Apple / iCloud Sign-In (OAuth 2.0 + OIDC, response_mode=form_post)
  app.get('/api/auth/apple/url', (_req, res) => {
    if (!isAppleConfigured()) {
      res.status(400).json({
        error:
          'iCloud (Apple) sign-in is not configured yet. Add APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce } = createOAuthState('apple');
    res.cookie(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 10 * 60 * 1000,
      path: '/auth/apple/callback',
    });
    const params = new URLSearchParams({
      client_id: (process.env['APPLE_CLIENT_ID'] || '').trim(),
      redirect_uri: getRedirectUri('/auth/apple/callback'),
      response_type: 'code',
      response_mode: 'form_post',
      scope: 'name email',
      state,
    });
    res.json({ url: `https://appleid.apple.com/auth/authorize?${params.toString()}` });
  });

  const handleAppleCallback = async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const clearNonce = () =>
      res.clearCookie(OAUTH_NONCE_COOKIE, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/auth/apple/callback',
      });

    try {
      const payload = (req.method === 'POST' ? req.body : req.query) as Record<string, unknown>;
      if (typeof payload.error === 'string' && payload.error) {
        clearNonce();
        res.status(400).send(renderOAuthCallbackHtml(false, 'iCloud sign-in was cancelled or denied.'));
        return;
      }

      const code = typeof payload.code === 'string' ? payload.code : '';
      const state = typeof payload.state === 'string' ? payload.state : '';
      const nonceCookie = typeof req.cookies?.[OAUTH_NONCE_COOKIE] === 'string' ? req.cookies[OAUTH_NONCE_COOKIE] : '';
      clearNonce();

      if (!code || !consumeOAuthState(state, nonceCookie, 'apple')) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Invalid or expired iCloud sign-in state. Please try again.'));
        return;
      }

      const clientSecret = signAppleClientSecret();
      const clientId = (process.env['APPLE_CLIENT_ID'] || '').trim();
      const tokenResp = await fetch('https://appleid.apple.com/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: getRedirectUri('/auth/apple/callback'),
        }),
      });

      const tokenData = (await tokenResp.json().catch(() => ({}))) as { id_token?: string; error?: string };
      if (!tokenResp.ok || !tokenData.id_token) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Could not exchange Apple authorization code.'));
        return;
      }

      const claims = decodeJwtPayload(tokenData.id_token);
      if (!claims || !validateIdTokenClaims(claims, 'https://appleid.apple.com', clientId)) {
        res.status(400).send(renderOAuthCallbackHtml(false, 'Apple identity token verification failed.'));
        return;
      }

      // Apple only sends the user's name on the very first authorization in req.body.user
      let appleName = '';
      if (typeof payload.user === 'string' && payload.user.trim()) {
        try {
          const parsedUser = JSON.parse(payload.user) as { name?: { firstName?: string; lastName?: string } };
          appleName = [parsedUser.name?.firstName, parsedUser.name?.lastName].filter(Boolean).join(' ').trim();
        } catch {
          // ignore malformed optional name payload
        }
      }

      const email = claims.email || `${claims.sub}@privaterelay.appleid.com`;
      const { userId } = findOrCreateOAuthUser('apple', claims.sub!, email, appleName || email.split('@')[0]);
      const sessionToken = createSession(userId);
      setSessionCookie(res, sessionToken);
      res.status(200).send(renderOAuthCallbackHtml(true));
    } catch (err) {
      clearNonce();
      res
        .status(500)
        .send(renderOAuthCallbackHtml(false, err instanceof Error ? err.message : 'iCloud sign-in failed.'));
    }
  };

  app.post(['/auth/apple/callback', '/auth/apple/callback/'], (req, res) => {
    void handleAppleCallback(req, res);
  });
  app.get(['/auth/apple/callback', '/auth/apple/callback/'], (req, res) => {
    void handleAppleCallback(req, res);
  });

  // Email & Password authentication
  app.post('/api/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const row = queryOne<{ id: string; email: string; role: string; rbac_role: string; password_hash: string; status: string; ban_reason: string | null }>(
      'SELECT id, email, role, rbac_role, password_hash, status, ban_reason FROM academy_users WHERE LOWER(email) = LOWER(?)',
      [parsed.data.email]
    );
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      recordLoginEvent(parsed.data.email, 'failed', 'email', req);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (row.status && row.status !== 'active') {
      recordLoginEvent(parsed.data.email, 'failed', 'email', req);
      res.status(403).json({
        error: row.ban_reason ? `Account ${row.status}: ${row.ban_reason}` : `Account is currently ${row.status}.`,
      });
      return;
    }
    const now = new Date().toISOString();
    if (isOwnerAdminEmail(row.email) && (row.role !== 'admin' || row.rbac_role !== 'super_admin')) {
      runSql("UPDATE academy_users SET role = 'admin', rbac_role = 'super_admin', last_seen_at = ? WHERE id = ?", [now, row.id]);
    } else {
      runSql('UPDATE academy_users SET last_seen_at = ? WHERE id = ?', [now, row.id]);
    }
    const user = loadUserState(row.id);
    if (!user) {
      res.status(404).json({ error: 'Account unavailable' });
      return;
    }
    const token = createSession(row.id);
    setSessionCookie(res, token);
    recordLoginEvent(row.email, 'success', 'email', req);
    res.json({ token, user });
  });

  app.post('/api/auth/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a name, valid email, and password (6+ characters).' });
      return;
    }
    const siteCfg = getSetting<{ registrationEnabled?: boolean }>('site_global', { registrationEnabled: true });
    if (siteCfg.registrationEnabled === false && !isOwnerAdminEmail(parsed.data.email.toLowerCase())) {
      res.status(403).json({ error: 'New account registrations are temporarily paused by an administrator.' });
      return;
    }
    const existing = queryOne<{ id: string }>('SELECT id FROM academy_users WHERE LOWER(email) = LOWER(?)', [
      parsed.data.email,
    ]);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const id = makeId('usr');
    const normalizedEmail = parsed.data.email.toLowerCase();
    const ownerAdmin = isOwnerAdminEmail(normalizedEmail);
    const role: 'learner' | 'admin' = ownerAdmin ? 'admin' : 'learner';
    const rbacRole = ownerAdmin ? 'super_admin' : 'learner';
    const state = makeDefaultUserState(id, parsed.data.name, normalizedEmail, role);
    state.authProvider = 'email';
    const passHash = hashPassword(parsed.data.password);
    const now = new Date().toISOString();
    const myRefCode =
      parsed.data.name.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase().padEnd(3, 'G') +
      Math.floor(10 + Math.random() * 89);
    const referredBy = parsed.data.referralCode ? parsed.data.referralCode.trim().toUpperCase() : null;
    runSql(
      `INSERT INTO academy_users (id, email, name, password_hash, role, rbac_role, status, auth_provider, xp, points_balance, points_earned, points_spent, streak_days, openings_mastered, puzzle_accuracy, public_profile, referral_code, referred_by, created_at, last_seen_at, state_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', 'email', ?, 100, 100, 0, ?, 0, 86, 1, ?, ?, ?, ?, ?, ?)`,
      [id, state.email, state.name, passHash, role, rbacRole, state.xp, state.streakDays, myRefCode, referredBy, now, now, JSON.stringify(state), now]
    );
    runSql(
      'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, NULL, ?, 100, 100, ?, ?, ?)',
      [makeId('ptx'), id, 'welcome_bonus', 'earn', 'Welcome Academy Starter Bonus', now]
    );
    const token = createSession(id);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: state });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    const usedCookie = Boolean(req.cookies?.[SESSION_COOKIE]);
    if (usedCookie && !isAllowedRequestOrigin(req.headers.origin, req.headers.host)) {
      res.status(403).json({ error: 'Invalid request origin' });
      return;
    }
    const token = getRequestToken(req);
    if (token) {
      runSql('DELETE FROM academy_sessions WHERE token = ?', [token]);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  });

  app.put('/api/me/state', requireAuth, (req: AuthedRequest, res) => {
    const incoming = req.body?.user as AcademyUser | undefined;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Missing user state payload' });
      return;
    }
    const existing = loadUserState(req.userId!);
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    // Preserve server-authoritative fields: id, email, role, subscription tier
    const merged: AcademyUser = {
      ...existing,
      ...incoming,
      id: existing.id,
      email: existing.email,
      role: req.userRole!,
      subscription: existing.subscription,
      subscriptionPlan: existing.subscriptionPlan,
      subscriptionEndsAt: existing.subscriptionEndsAt,
    };
    const saved = saveUserStateToDb(req.userId!, merged, req.userRole!);
    res.json({ user: saved });
  });

  app.post('/api/subscription/change', requireAuth, (req: AuthedRequest, res) => {
    const parsed = subscriptionSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subscription plan' });
      return;
    }
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const now = new Date().toISOString();
    const userRow = queryOne<{ referred_by: string | null }>('SELECT referred_by FROM academy_users WHERE id = ?', [req.userId!]);
    if (parsed.data.plan === 'free') {
      const wasPremium = user.subscription === 'premium';
      user.subscription = 'free';
      user.subscriptionPlan = null;
      user.subscriptionEndsAt = null;
      if (wasPremium) {
        runSql(
          'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, 0, ?, ?)',
          [makeId('bev'), req.userId!, 'monthly', 'cancellation', userRow?.referred_by ?? null, now]
        );
      }
      const saved = saveUserStateToDb(req.userId!, user, req.userRole!);
      res.json({ user: saved });
      return;
    }
    res.status(402).json({
      error: 'Complete checkout to activate a paid plan.',
      requiresCheckout: true,
    });
  });

  // Mount Points, Unlocks, Tutorials, Business & Revenue, Payments, and Admin Control Panel APIs
  app.use('/api/auth/login', createSimpleRateLimiter(60_000, 30, 'login'));
  app.use('/api/auth/register', createSimpleRateLimiter(60_000, 15, 'register'));
  app.use('/api/community/report', createSimpleRateLimiter(60_000, 20, 'report'));
  app.use('/api/payments/checkout/session', createSimpleRateLimiter(60_000, 20, 'checkout'));
  app.use('/api/support/tickets', createSimpleRateLimiter(60_000, 15, 'support_ticket'));
  app.use('/api/features/', createSimpleRateLimiter(60_000, 40, 'feature_unlock'));
  app.use(createPaymentRouter({ requireAuth, loadUserState, saveUserStateToDb }));
  app.use(createAcademyExtensionRouter({ requireAuth, loadUserState, saveUserStateToDb }));
  app.use(createMasterAdminRouter({ requireAuth, loadUserState }));
  app.use(createStudioAiRouter({ requireAuth }));
  app.use(createEnterpriseAdminRouter({ requireAuth }));
  app.use(createAdminPowerRouter({ requireAuth, loadUserState, saveUserStateToDb }));
  app.use(createFeatureUnlockRouter({ requireAuth, getBearerToken: getRequestToken, loadUserState, saveUserStateToDb }));
  app.use(createOpeningBreakdownRouter({ requireAuth }));
  app.use(createOpeningEntitlementRouter({ requireAuth, requireAdmin }));
  app.use(createAppearanceRouter({ requireAdmin }));
  app.use(createPhase1Router({ requireAuth, requireAdmin, loadUserState, saveUserStateToDb }));
  app.use(createPhase2Router({ requireAuth, requireAdmin, loadUserState, saveUserStateToDb }));
  app.use(createPhase3Router({ requireAuth, requireAdmin, loadUserState, saveUserStateToDb }));
  initAdventureOpsDb();
  initStorageAuditDb();
  app.use(createAdventureControlRouter({ requireAuth, loadUserState }));
  app.use(createAdventureOpsRouter({ requireAuth, loadUserState }));
  app.use(createStorageAdminRouter({ requireAdmin }));
  app.use(createPhase4Router({ requireAuth, requireAdmin, loadUserState, saveUserStateToDb }));
  app.use(createPhase5Router({ requireAuth, requireAdmin, loadUserState }));

  // Openings & Explorer
  app.get('/api/openings', (req, res) => {
    let includeUnpublished = false;
    if (req.query.all === 'true') {
      const token = getRequestToken(req);
      if (token) {
        const s = queryOne<{ user_id: string }>('SELECT user_id FROM academy_sessions WHERE token = ?', [token]);
        if (s) {
          const u = queryOne<{ role: string }>('SELECT role FROM academy_users WHERE id = ?', [s.user_id]);
          if (u?.role === 'admin') includeUnpublished = true;
        }
      }
    }
    res.json({ openings: getAllOpenings(includeUnpublished) });
  });

  // Leaderboards
  app.get('/api/leaderboards', (_req, res) => {
    const rows = queryAll<{
      id: string;
      name: string;
      xp: number;
      openings_mastered: number;
      streak_days: number;
      puzzle_accuracy: number;
    }>(
      `SELECT id, name, xp, openings_mastered, streak_days, puzzle_accuracy
       FROM academy_users
       WHERE public_profile = 1
       ORDER BY xp DESC
       LIMIT 25`
    );
    const entries: LeaderboardEntry[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      xp: r.xp,
      rank: getRankForXp(r.xp).current.title,
      openingsMastered: r.openings_mastered,
      streakDays: r.streak_days,
      puzzleAccuracy: r.puzzle_accuracy,
      weeklyPoints: Math.round(r.xp * 0.22 + r.streak_days * 15),
    }));
    res.json({ entries });
  });

  // Friend Challenges
  app.get('/api/challenges', (_req, res) => {
    const rows = queryAll<{
      id: string;
      code: string;
      creator_name: string;
      opening_id: string;
      opening_name: string;
      mode: FriendChallenge['mode'];
      target_score: number;
      best_player: string | null;
      best_score: number | null;
      created_at: string;
    }>('SELECT * FROM friend_challenges ORDER BY created_at DESC LIMIT 20');
    const challenges: FriendChallenge[] = rows.map((r) => ({
      id: r.id,
      code: r.code,
      creatorName: r.creator_name,
      openingId: r.opening_id,
      openingName: r.opening_name,
      mode: r.mode,
      targetScore: r.target_score,
      createdAt: r.created_at,
      bestAttempt:
        r.best_player && r.best_score !== null
          ? { player: r.best_player, score: r.best_score }
          : undefined,
    }));
    res.json({ challenges });
  });

  app.post('/api/challenges', requireAuth, (req: AuthedRequest, res) => {
    const parsed = challengeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid challenge payload' });
      return;
    }
    const user = loadUserState(req.userId!);
    const id = makeId('ch');
    const prefix = parsed.data.openingName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X');
    const code = `${prefix}-${Math.floor(10 + Math.random() * 89)}`;
    const now = new Date().toISOString();
    const challenge: FriendChallenge = {
      id,
      code,
      creatorName: user?.name || 'Academy Player',
      openingId: parsed.data.openingId,
      openingName: parsed.data.openingName,
      mode: parsed.data.mode,
      targetScore: Math.round(parsed.data.targetScore),
      createdAt: now,
      bestAttempt: { player: user?.name || 'Academy Player', score: Math.round(parsed.data.targetScore) },
    };
    runSql(
      `INSERT INTO friend_challenges (id, code, creator_name, opening_id, opening_name, mode, target_score, best_player, best_score, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        challenge.id,
        challenge.code,
        challenge.creatorName,
        challenge.openingId,
        challenge.openingName,
        challenge.mode,
        challenge.targetScore,
        challenge.bestAttempt?.player ?? null,
        challenge.bestAttempt?.score ?? null,
        challenge.createdAt,
      ]
    );
    res.status(201).json({ challenge });
  });

  // Multiplayer Rooms REST endpoints
  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomsManager.getPublicSummaries() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const room = roomsManager.getPublicRoom(String(req.params.code));
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the code and try again.' });
      return;
    }
    res.json({ room });
  });

  app.post('/api/rooms', requireAuth, (req: AuthedRequest, res) => {
    const parsed = createRoomSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room settings.' });
      return;
    }
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const room = roomsManager.createRoom({
      hostId: user.id,
      hostName: user.name,
      hostClientId: parsed.data.clientId,
      name: parsed.data.name,
      colorChoice: parsed.data.colorChoice,
      timeControl: parsed.data.timeControl,
      isPrivate: parsed.data.isPrivate,
    });
    res.status(201).json({ room: roomsManager.getPublicRoom(room.code) });
  });

  app.post('/api/rooms/:code/join', requireAuth, (req: AuthedRequest, res) => {
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.trim().slice(0, 80) : undefined;
    const result = roomsManager.joinRoomSeat(String(req.params.code), user.id, user.name, clientId);
    if ('conflict' in result) {
      res.status(409).json({
        error: 'This account is already seated in this room. Sign in with another Google, iCloud, or email account to play.',
      });
      return;
    }
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/rooms/:code', requireAuth, (req: AuthedRequest, res) => {
    const result = roomsManager.deleteRoom(String(req.params.code), req.userId!);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // Server-side Gemini AI Chess Coach (strictly grounded in live board state)
  app.post('/api/coach', async (req, res) => {
    const parsed = coachSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid question and board state.' });
      return;
    }
    const coachCfg = getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS);
    if (!coachCfg.enabled) {
      res.status(503).json({ error: coachCfg.fallbackMessage || 'AI Coach is currently paused by an administrator.' });
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: coachCfg.fallbackMessage || 'AI Coach is currently unavailable because GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const { question, fen, moves, openingName, evalCp, bestMove, legalMoves, history } = parsed.data;
    const evalSummary =
      typeof evalCp === 'number'
        ? `${evalCp >= 0 ? '+' : ''}${(evalCp / 100).toFixed(2)} (positive favors White, negative favors Black)`
        : 'Not yet evaluated';

    const historyLines = (history || [])
      .slice(-12)
      .filter((m) => m.content.trim().length > 0)
      .map((m) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.content.trim()}`);

    const prompt = [
      `Opening context: ${openingName || 'Open play / Unclassified'}`,
      `Current FEN: ${fen}`,
      `Moves played (SAN): ${moves.length > 0 ? moves.join(' ') : '(starting position)'}`,
      `Engine evaluation: ${evalSummary}`,
      `Engine top candidate move: ${bestMove || 'Not provided'}`,
      `Legal moves available (${legalMoves.length}): ${legalMoves.slice(0, 40).join(', ')}`,
      ...(historyLines.length > 0
        ? ['', 'Previous Conversation Context (newest last):', ...historyLines]
        : []),
      '',
      `Student question: ${question}`,
    ].join('\n');

    const personalityNote =
      coachCfg.personality === 'concise_gm'
        ? 'Speak like a crisp, direct Grandmaster.'
        : coachCfg.personality === 'socratic'
          ? 'Guide the learner with thoughtful questions and hints.'
          : 'Be warm, encouraging, and precise.';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are a chess opening coach inside Gambit Academy. ${personalityNote} Explanation level: ${coachCfg.explanationStyle}. Ground every claim strictly in the provided FEN, move list, legal moves, and engine evaluation. Never invent illegal moves or fabricate evaluations or database percentages. Keep answers clear, structured, and concise (under 140 words).`,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'The AI Coach returned an empty response. Please try again.' });
        return;
      }
      res.json({ answer: text, source: 'gemini' });
    } catch (err) {
      console.error('Gemini coach error:', err);
      res.status(502).json({ error: 'AI Coach request failed. Please try again shortly.' });
    }
  });

  // Admin endpoints
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const openings = getAllOpenings(true);
    const users = queryAll<{
      id: string;
      name: string;
      email: string;
      role: string;
      xp: number;
      streak_days: number;
      openings_mastered: number;
    }>(
      'SELECT id, name, email, role, xp, streak_days, openings_mastered FROM academy_users ORDER BY xp DESC'
    );
    res.json({ openings, users });
  });

  app.post('/api/admin/openings', requireAdmin, (req, res) => {
    const parsed = adminCreateOpeningSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Check all opening fields before saving.' });
      return;
    }
    const sans = parsed.data.movesCsv
      .split(/[\s,]+/)
      .map((s) => s.replace(/^\d+\.+/, '').trim())
      .filter(Boolean);
    if (sans.length === 0) {
      res.status(400).json({ error: 'Provide at least one legal SAN move.' });
      return;
    }
    const check = validateMoves(sans);
    if (!check.valid) {
      res.status(400).json({ error: `Illegal move sequence: ${check.error}` });
      return;
    }

    const id = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 48) || makeId('op');
    const uniqueId = queryOne('SELECT id FROM openings WHERE id = ?', [id]) ? `${id}_${Date.now().toString(36)}` : id;

    const opening: Opening = {
      id: uniqueId,
      name: parsed.data.name,
      eco: parsed.data.eco.toUpperCase(),
      side: parsed.data.side,
      difficulty: parsed.data.difficulty,
      category: 'Custom Academy Repertoire',
      summary: parsed.data.summary,
      keyIdeas: [parsed.data.explanation],
      tags: ['Academy', parsed.data.side, parsed.data.difficulty],
      premium: false,
      published: parsed.data.published,
      requiredPoints: 200,
      availableToAll: false,
      hiddenUntilUnlocked: false,
      allowPreview: true,
      prerequisiteOpeningId: null,
      promoTag: 'New',
      accessDurationDays: null,
      coursePriceCents: 999,
      popularityNote: 'Verified custom line validated with chess.js legal move checking.',
      variations: [
        {
          id: `${uniqueId}_main`,
          name: parsed.data.variationName,
          eco: parsed.data.eco.toUpperCase(),
          difficulty: parsed.data.difficulty,
          kind: 'Mainline',
          objective: parsed.data.summary,
          description: parsed.data.explanation,
          moves: sans.map((san, idx) => ({
            san,
            whyThisMove: idx === 0 ? parsed.data.explanation : `Continues the ${parsed.data.variationName} line accurately.`,
            squaresControlled: [],
            strategicObjective: parsed.data.summary,
            beginnerTip: 'Verify piece development and king safety before launching a tactical attack.',
            watchFor: 'Look for early central breaks or hanging pieces from your opponent.',
            category: 'theory',
          })),
        },
      ],
      quizzes: [
        {
          id: `${uniqueId}_q1`,
          type: 'mcq',
          question: `What is the opening move of ${parsed.data.name} (${parsed.data.variationName})?`,
          options: Array.from(new Set([sans[0], 'e4', 'd4', 'Nf3', 'c4'])).slice(0, 4),
          correctAnswer: sans[0],
          explanation: parsed.data.explanation,
        },
      ],
    };

    const now = new Date().toISOString();
    runSql(
      'INSERT INTO openings (id, eco, name, side, difficulty, published, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [opening.id, opening.eco, opening.name, opening.side, opening.difficulty, opening.published ? 1 : 0, JSON.stringify(opening), now]
    );
    writeAuditLog((req as AuthedRequest).userId || 'admin', 'Admin', 'opening.created', opening.id, opening.name);
    res.status(201).json({ opening });
  });

  app.patch('/api/admin/openings/:id/publish', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    const published = Boolean(req.body?.published);
    const row = queryOne<{ payload_json: string }>('SELECT payload_json FROM openings WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'Opening not found' });
      return;
    }
    const opening = JSON.parse(row.payload_json) as Opening;
    if (published) {
      for (const v of opening.variations) {
        const check = validateMoves(v.moves.map((m) => m.san));
        if (!check.valid) {
          res.status(400).json({ error: `Cannot publish "${opening.name}" — ${v.name}: ${check.error}` });
          return;
        }
      }
    }
    opening.published = published;
    runSql('UPDATE openings SET published = ?, payload_json = ?, updated_at = ? WHERE id = ?', [
      published ? 1 : 0,
      JSON.stringify(opening),
      new Date().toISOString(),
      id,
    ]);
    writeAuditLog((req as AuthedRequest).userId || 'admin', 'Admin', 'opening.publish_toggled', id, `${opening.name}: published=${published}`);
    res.json({ opening });
  });

  app.delete('/api/admin/openings/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    const existing = queryOne('SELECT id FROM openings WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Opening not found' });
      return;
    }
    runSql('DELETE FROM openings WHERE id = ?', [id]);
    writeAuditLog((req as AuthedRequest).userId || 'admin', 'Admin', 'opening.deleted', id, 'Deleted opening');
    res.json({ ok: true });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get(/^(?!\/api|\/auth\/|\/robots\.txt$|\/sitemap\.xml$|\/@|\/src\/|\/node_modules\/).*/, async (req, res, next) => {
      // Let static files with extensions fall through (e.g. .png, .svg, .js, .css, .json)
      if (path.extname(req.path)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const raw = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, raw);
        const withSeo = injectSeoIntoHtml(transformed, req.path);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(withSeo);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname);
    const prodIndexPath = path.join(distDir, 'index.html');
    const prodIndexHtml = fs.existsSync(prodIndexPath) ? fs.readFileSync(prodIndexPath, 'utf-8') : '';
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      '/src/assets/images',
      express.static(path.join(distDir, 'src/assets/images'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
      })
    );
    app.get(/^(?!\/api|\/auth\/|\/robots\.txt$|\/sitemap\.xml$).*/, (req, res) => {
      const baseHtml = prodIndexHtml || fs.readFileSync(prodIndexPath, 'utf-8');
      const withSeo = injectSeoIntoHtml(baseHtml, req.path);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(withSeo);
    });
  }

  const httpServer = createHttpServer(app);
  roomsManager.initWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Gambit Academy server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Gambit Academy server:', err);
  process.exit(1);
});
