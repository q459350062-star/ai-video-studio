import { createHmac, timingSafeEqual } from 'node:crypto';

function signature(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function issueSession(password, secret, now = Date.now()) {
  if (!process.env.STUDIO_ACCESS_PASSWORD || password !== process.env.STUDIO_ACCESS_PASSWORD) return null;
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
  const payload = Buffer.from(JSON.stringify({ sub: 'studio-user', exp: Math.floor(now / 1000) + 8 * 60 * 60 })).toString('base64url');
  return payload + '.' + signature(payload, secret);
}

export function verifySession(token, secret, now = Date.now()) {
  if (!token || !secret || typeof token !== 'string') return false;
  const [payload, supplied, extra] = token.split('.');
  if (!payload || !supplied || extra) return false;
  const expected = signature(payload, secret);
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return claims.sub === 'studio-user' && Number.isFinite(claims.exp) && claims.exp > Math.floor(now / 1000);
  } catch { return false; }
}
