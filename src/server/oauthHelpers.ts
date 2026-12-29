import crypto from 'crypto';
import type { AcademyUser } from '../chess/types.ts';
import { makeDefaultUserState, queryOne, runSql } from './chessDb.ts';
import { generateSessionToken, hashPassword, makeId } from './auth.ts';

export const OAUTH_NONCE_COOKIE = 'gambit_oauth_nonce';
export const SESSION_COOKIE = 'gambit_session';
export const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;

interface PendingOAuthState {
  nonceHash: string;
  provider: 'google' | 'apple';
  expiresAt: number;
}

const g = globalThis as unknown as {
  __gambitOAuthStates?: Map<string, PendingOAuthState>;
};

function getStateStore(): Map<string, PendingOAuthState> {
  if (!g.__gambitOAuthStates) {
    g.__gambitOAuthStates = new Map<string, PendingOAuthState>();
  }
  return g.__gambitOAuthStates;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function getOwnerAdminEmail(): string {
  return (process.env['ADMIN_EMAIL'] || 'petsknowit@gmail.com').trim().toLowerCase();
}

export function isOwnerAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === getOwnerAdminEmail();
}

export function getAppUrl(): string {
  const raw = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (raw) return raw;
  const port = Number(process.env['PORT'] || 3000);
  return `http://localhost:${port}`;
}

export function getExpectedOrigin(): string | null {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return null;
  }
}

export function getRedirectUri(callbackPath: string): string {
  const normalizedPath = callbackPath.startsWith('/') ? callbackPath : `/${callbackPath}`;
  return `${getAppUrl()}${normalizedPath}`;
}

export function isAllowedRequestOrigin(originHeader: string | undefined, hostHeader?: string | undefined): boolean {
  if (!originHeader) return true; // Non-browser / same-origin navigation without Origin header
  try {
    const reqOrigin = new URL(originHeader).origin;
    const expected = getExpectedOrigin();
    if (expected && reqOrigin === expected) return true;
    if (hostHeader && (reqOrigin === `https://${hostHeader}` || reqOrigin === `http://${hostHeader}`)) return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin)) return true;
    return false;
  } catch {
    return false;
  }
}

export function createOAuthState(provider: 'google' | 'apple'): { state: string; nonce: string } {
  const store = getStateStore();
  const now = Date.now();
  // Prune expired entries first
  for (const [k, v] of store.entries()) {
    if (v.expiresAt <= now) store.delete(k);
  }
  while (store.size >= MAX_PENDING_STATES) {
    const firstKey = store.keys().next().value;
    if (firstKey === undefined) break;
    store.delete(firstKey);
  }
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  store.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  state: string | undefined,
  nonceCookie: string | undefined,
  provider: 'google' | 'apple'
): boolean {
  if (!state || !nonceCookie) return false;
  const store = getStateStore();
  const entry = store.get(state);
  if (!entry) return false;
  // Always delete single-use state immediately
  store.delete(state);
  if (entry.provider !== provider || entry.expiresAt <= Date.now()) {
    return false;
  }
  const expectedBuf = Buffer.from(entry.nonceHash, 'hex');
  const actualBuf = Buffer.from(sha256Hex(nonceCookie), 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function isGoogleConfigured(): boolean {
  return Boolean(process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim());
}

export function isAppleConfigured(): boolean {
  return Boolean(
    process.env['APPLE_CLIENT_ID']?.trim() &&
      process.env['APPLE_TEAM_ID']?.trim() &&
      process.env['APPLE_KEY_ID']?.trim() &&
      process.env['APPLE_PRIVATE_KEY']?.trim()
  );
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signAppleClientSecret(): string {
  const teamId = (process.env['APPLE_TEAM_ID'] || '').trim();
  const keyId = (process.env['APPLE_KEY_ID'] || '').trim();
  const clientId = (process.env['APPLE_CLIENT_ID'] || '').trim();
  const rawKey = (process.env['APPLE_PRIVATE_KEY'] || '').trim().replace(/\\n/g, '\n');

  if (!teamId || !keyId || !clientId || !rawKey) {
    throw new Error('Apple Sign-In credentials are not fully configured.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = {
    iss: teamId,
    iat: now,
    exp: now + 60 * 5,
    aud: 'https://appleid.apple.com',
    sub: clientId,
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const privateKey = crypto.createPrivateKey({ key: rawKey, format: 'pem' });
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export interface DecodedIdToken {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
}

export function decodeJwtPayload(idToken: string): DecodedIdToken | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const json = base64UrlDecode(parts[1]);
    const parsed = JSON.parse(json) as DecodedIdToken;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function validateIdTokenClaims(
  claims: DecodedIdToken,
  expectedIssuer: string | string[],
  expectedAudience: string
): boolean {
  const issuers = Array.isArray(expectedIssuer) ? expectedIssuer : [expectedIssuer];
  if (!claims.iss || !issuers.includes(claims.iss)) return false;
  const audMatch = Array.isArray(claims.aud)
    ? claims.aud.includes(expectedAudience)
    : claims.aud === expectedAudience;
  if (!audMatch) return false;
  if (typeof claims.exp === 'number' && claims.exp * 1000 < Date.now() - 30_000) return false;
  if (!claims.sub) return false;
  return true;
}

export function findOrCreateOAuthUser(
  provider: 'google' | 'apple',
  sub: string,
  rawEmail: string,
  rawName: string
): { userId: string; isNew: boolean } {
  const email = rawEmail.trim().toLowerCase();
  const displayName = (rawName || email.split('@')[0] || 'Player').trim().slice(0, 80);
  const now = new Date().toISOString();
  const ownerAdmin = isOwnerAdminEmail(email);

  // Match by provider + sub first, then by email
  let existing = queryOne<{
    id: string;
    role: string;
    rbac_role: string;
    status: string;
    ban_reason: string | null;
    state_json: string;
    name: string;
  }>(
    'SELECT id, role, rbac_role, status, ban_reason, state_json, name FROM academy_users WHERE auth_provider = ? AND provider_sub = ?',
    [provider, sub]
  );

  if (!existing && email) {
    existing = queryOne(
      'SELECT id, role, rbac_role, status, ban_reason, state_json, name FROM academy_users WHERE LOWER(email) = LOWER(?)',
      [email]
    );
  }

  if (existing) {
    if (existing.status && existing.status !== 'active') {
      throw new Error(
        existing.ban_reason
          ? `Account ${existing.status}: ${existing.ban_reason}`
          : `Account is currently ${existing.status}.`
      );
    }
    const nextRole = ownerAdmin ? 'admin' : existing.role === 'admin' ? 'admin' : 'learner';
    const nextRbac = ownerAdmin ? 'super_admin' : existing.rbac_role || (nextRole === 'admin' ? 'super_admin' : 'learner');
    const state = JSON.parse(existing.state_json) as AcademyUser;
    state.role = nextRole;
    state.authProvider = provider;
    if (!state.name && displayName) state.name = displayName;
    runSql(
      `UPDATE academy_users
       SET auth_provider = ?, provider_sub = ?, role = ?, rbac_role = ?, last_seen_at = ?, updated_at = ?, state_json = ?
       WHERE id = ?`,
      [provider, sub, nextRole, nextRbac, now, now, JSON.stringify(state), existing.id]
    );
    return { userId: existing.id, isNew: false };
  }

  const id = makeId('usr');
  const role: 'learner' | 'admin' = ownerAdmin ? 'admin' : 'learner';
  const rbacRole = ownerAdmin ? 'super_admin' : 'learner';
  const state = makeDefaultUserState(id, displayName, email, role);
  state.authProvider = provider;
  // Random unguessable password hash since account signs in via OAuth
  const passHash = hashPassword(generateSessionToken());
  const myRefCode =
    displayName.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase().padEnd(3, 'G') +
    Math.floor(10 + Math.random() * 89);

  runSql(
    `INSERT INTO academy_users (id, email, name, password_hash, role, rbac_role, status, auth_provider, provider_sub, xp, points_balance, points_earned, points_spent, streak_days, openings_mastered, puzzle_accuracy, public_profile, referral_code, referred_by, created_at, last_seen_at, state_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 100, 100, 0, ?, 0, 86, 1, ?, NULL, ?, ?, ?, ?)`,
    [
      id,
      email,
      displayName,
      passHash,
      role,
      rbacRole,
      provider,
      sub,
      state.xp,
      state.streakDays,
      myRefCode,
      now,
      now,
      JSON.stringify(state),
      now,
    ]
  );

  runSql(
    'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, NULL, ?, 100, 100, ?, ?, ?)',
    [makeId('ptx'), id, 'welcome_bonus', 'earn', 'Welcome Academy Starter Bonus', now]
  );

  return { userId: id, isNew: true };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const safeError = JSON.stringify(errorMessage || 'Authentication failed. Please try again.');
  const payload = success
    ? `{ type: 'OAUTH_AUTH_SUCCESS' }`
    : `{ type: 'OAUTH_AUTH_ERROR', error: ${safeError} }`;
  const heading = success ? 'Sign-in complete' : 'Sign-in failed';
  const subcopy = success
    ? 'Returning to Gambit Academy...'
    : (errorMessage || 'Authentication failed. Please close this window and try again.')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Gambit Academy Sign-In</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #101827; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; text-align: center; }
    .card { max-width: 380px; background: #182235; border: 1px solid #334155; border-radius: 16px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 18px; color: ${success ? '#E5B85C' : '#EF4444'}; }
    p { margin: 0; font-size: 13px; color: #AAB7C9; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${heading}</h1>
    <p>${subcopy}</p>
  </div>
  <script>
    (function () {
      var targetOrigin = window.location.origin;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${payload}, targetOrigin);
        }
      } catch (_e) {}
      setTimeout(function () {
        try { window.close(); } catch (_e) {}
      }, ${success ? 150 : 2800});
    })();
  </script>
</body>
</html>`;
}
