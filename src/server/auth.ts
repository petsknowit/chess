import crypto from 'crypto';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function makeReceiptNumber(): string {
  const num = crypto.randomInt(100000, 999999);
  return `VY-${new Date().getFullYear()}-${num}`;
}

export function makePaymentIntentId(): string {
  return `pi_test_${crypto.randomBytes(10).toString('hex')}`;
}

export function isUserProActive(
  user: { subscription?: string; subscriptionEndsAt?: string | null } | null | undefined,
  role?: string | null
): boolean {
  if (role === 'admin') return true;
  if (!user || user.subscription !== 'premium') return false;
  if (user.subscriptionEndsAt) {
    const endMs = new Date(user.subscriptionEndsAt).getTime();
    if (Number.isFinite(endMs) && endMs <= Date.now()) {
      return false;
    }
  }
  return true;
}

