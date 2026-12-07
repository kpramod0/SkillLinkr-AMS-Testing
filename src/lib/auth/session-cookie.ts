import crypto from 'crypto';

const IS_DEV_OR_TEST = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';

function getSessionSecret(): string | null {
  return (
    process.env.CONTROL_PLANE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.AMS_SERVICE_PRIVATE_KEY ||
    null
  );
}

const MAX_COOKIE_LENGTH = 8192;
const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_CLOCK_SKEW_SECONDS = 300;

/**
 * Signs an AMS session payload as `<base64url(json)>.<base64url(hmac)>`.
 */
export function signAmsSessionCookie(payload: Record<string, any>): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const enriched = {
    ...payload,
    iat: typeof payload.iat === 'number' ? payload.iat : nowSec,
    exp: typeof payload.exp === 'number' ? payload.exp : nowSec + DEFAULT_TTL_SECONDS,
  };
  const json = JSON.stringify(enriched);
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('Missing server session signing secret');
  }
  const body = Buffer.from(json, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function isTimestampValid(parsed: Record<string, any>): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof parsed.exp === 'number') {
    if (!Number.isFinite(parsed.exp) || nowSec > parsed.exp) return false;
  } else if (typeof parsed.created_at === 'string') {
    const createdMs = Date.parse(parsed.created_at);
    if (!Number.isFinite(createdMs)) return false;
    const createdSec = Math.floor(createdMs / 1000);
    if (createdSec - nowSec > MAX_CLOCK_SKEW_SECONDS) return false;
    if (nowSec - createdSec > DEFAULT_TTL_SECONDS) return false;
  }
  if (typeof parsed.iat === 'number') {
    if (!Number.isFinite(parsed.iat) || parsed.iat - nowSec > MAX_CLOCK_SKEW_SECONDS) return false;
  }
  return true;
}

/**
 * Verifies an AMS session cookie.
 * Unsigned JSON cookies are strictly rejected.
 */
export function verifyAmsSessionCookie(rawValue: string | undefined | null): Record<string, any> | null {
  if (!rawValue || rawValue.length > MAX_COOKIE_LENGTH) return null;
  let val = rawValue;
  try {
    val = decodeURIComponent(rawValue);
  } catch {
    return null;
  }
  if (val.length > MAX_COOKIE_LENGTH) return null;

  const dotIdx = val.indexOf('.');
  if (dotIdx <= 0 || val.indexOf('.', dotIdx + 1) !== -1 || val.trimStart().startsWith('{')) {
    return null;
  }

  const body = val.slice(0, dotIdx);
  const sig = val.slice(dotIdx + 1);
  if (!body || !sig) return null;

  const secret = getSessionSecret();
  if (!secret) return null;
  try {
    const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || !isTimestampValid(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
