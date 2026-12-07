import crypto from 'crypto';

const reqMod = eval('require') as NodeRequire;
const pg = reqMod('pg');
const { createRemoteJWKSet, jwtVerify, SignJWT } = reqMod('jose');

const KC_BASE = process.env.KEYCLOAK_URL || 'http://127.0.0.1:18080';
const KC_REALM = process.env.KEYCLOAK_REALM || 'skilllinkr-staging';
const KC_ISSUER = process.env.KEYCLOAK_ISSUER || `${KC_BASE}/realms/${KC_REALM}`;
const JWKS = createRemoteJWKSet(new URL(`${KC_ISSUER}/protocol/openid-connect/certs`));
const STORAGE_SECRET = process.env.STORAGE_SIGNING_SECRET || '';
const CENTRIFUGO_SECRET = new TextEncoder().encode(process.env.CENTRIFUGO_HMAC_SECRET || '');

const g = globalThis as unknown as { __p472Bouncer?: any; __p472Admin?: any };
export const bouncerPool = g.__p472Bouncer ?? (g.__p472Bouncer = new pg.Pool({ connectionString: process.env.PGBOUNCER_URL || process.env.DATABASE_URL, max: 60 }));
export const adminPool = g.__p472Admin ?? (g.__p472Admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL, max: 30 }));

export async function verifyKeycloakTokenString(token: string, expectedClient: string) {
  if (!token) return { ok: false as const, status: 401, error: 'Unauthorized' };
  let payload: any;
  try {
    const res = await jwtVerify(token, JWKS, { issuer: KC_ISSUER });
    payload = res.payload;
  } catch (e: any) {
    return { ok: false as const, status: 401, error: `Invalid JWT: ${e.message}` };
  }
  const azp = payload.azp || (Array.isArray(payload.aud) ? payload.aud[0] : payload.aud);
  if (azp !== expectedClient && payload.aud !== expectedClient) {
    return { ok: false as const, status: 403, error: `Wrong audience: ${azp}` };
  }
  const r = await adminPool.query(
    `SELECT u.id, u.email, u.full_name, u.university_domain, u.department, u.year_of_study, u.skills,
            u.swap_section_current, u.swap_section_target, u.swap_room_current, u.swap_room_target,
            u.is_suspended, sr.revoked_after
     FROM identity_mappings im
     JOIN users u ON u.id = im.user_id
     LEFT JOIN session_revocations sr ON sr.user_id = u.id
     WHERE im.provider = 'keycloak' AND im.subject = $1`,
    [payload.sub]
  );
  if (!r.rows.length) return { ok: false as const, status: 403, error: 'Unmapped identity' };
  const user = r.rows[0];
  if (user.is_suspended) return { ok: false as const, status: 403, error: 'User suspended' };
  if (user.revoked_after && payload.iat * 1000 <= new Date(user.revoked_after).getTime()) {
    return { ok: false as const, status: 401, error: 'Session revoked' };
  }
  return { ok: true as const, user, claims: payload };
}

export async function verifyKeycloakUser(req: Request, expectedClient: string) {
  const auth = req.headers.get('authorization') || '';
  let token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    const cookieHdr = req.headers.get('cookie') || '';
    const m = cookieHdr.match(/(?:^|;\s*)p473_kc_token=([^;]+)/);
    if (m) token = decodeURIComponent(m[1]);
  }
  return verifyKeycloakTokenString(token, expectedClient);
}

export async function withRlsTx<T>(userId: string, fn: (c: any) => Promise<T>): Promise<T> {
  const c = await bouncerPool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
    const res = await fn(c);
    await c.query('COMMIT');
    return res;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function withTenantTx<T>(userId: string, institutionId: string, fn: (c: any) => Promise<T>): Promise<T> {
  const c = await bouncerPool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
    await c.query(`SELECT set_config('app.current_institution_id', $1, true)`, [institutionId]);
    const res = await fn(c);
    await c.query('COMMIT');
    return res;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

function extractBearerOrCookieToken(req: Request): string {
  const auth = req.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookieHdr = req.headers.get('cookie') || '';
  const m = cookieHdr.match(/(?:^|;\s*)p473_kc_token=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

function tokenBindHash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
}

export function signMfaCookie(userId: string, accessToken: string, ttlSeconds = 3600): string {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;
  const jti = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const bind = tokenBindHash(accessToken);
  const payload = `${userId}.${bind}.${iat}.${exp}.${jti}`;
  const primaryKey = process.env.MFA_SIGNING_SECRET ? new TextEncoder().encode(process.env.MFA_SIGNING_SECRET) : INTERNAL_SERVICE_SECRET;
  const sig = crypto.createHmac('sha256', primaryKey).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyMfaCookie(req: Request, userId: string): boolean {
  const rawToken = extractBearerOrCookieToken(req);
  if (!rawToken) return false;
  const cookieHdr = req.headers.get('cookie') || '';
  const m = cookieHdr.match(/(?:^|;\s*)p473_mfa_token=([^;]+)/);
  if (!m) return false;
  const parts = decodeURIComponent(m[1]).split('.');
  if (parts.length !== 6) return false;
  const [cid, bind, iatStr, expStr, jti, sig] = parts;
  if (cid !== userId) return false;
  if (bind !== tokenBindHash(rawToken)) return false;
  const now = Math.floor(Date.now() / 1000);
  const iat = Number(iatStr);
  const exp = Number(expStr);
  if (!Number.isFinite(iat) || !Number.isFinite(exp) || iat > now + 30 || exp < now || !jti) return false;
  const payload = `${cid}.${bind}.${iatStr}.${expStr}.${jti}`;
  const keys = [
    process.env.MFA_SIGNING_SECRET ? new TextEncoder().encode(process.env.MFA_SIGNING_SECRET) : INTERNAL_SERVICE_SECRET,
    ...(process.env.MFA_SIGNING_PREVIOUS_SECRET ? [new TextEncoder().encode(process.env.MFA_SIGNING_PREVIOUS_SECRET)] : []),
  ];
  return keys.some((k) => {
    const expected = crypto.createHmac('sha256', k).update(payload).digest('hex');
    return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  });
}

export async function checkGrant(userId: string, portal: string, scopeId: string, req: Request) {
  const headerMfa = req.headers.get('x-mfa-verified') === 'true';
  const cookieMfa = verifyMfaCookie(req, userId);
  if (!headerMfa && !cookieMfa) return { ok: false, status: 403, error: 'MFA required' };
  const gRes = await adminPool.query(
    `SELECT 1 FROM portal_grants WHERE user_id = $1 AND portal = $2 AND scope_id = $3 AND revoked_at IS NULL`,
    [userId, portal, scopeId]
  );
  if (!gRes.rows.length) return { ok: false, status: 403, error: `Missing active ${portal} grant for ${scopeId}` };
  return { ok: true };
}

export function signStorageUrl(method: string, objectKey: string, ttlSeconds = 60) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto.createHmac('sha256', STORAGE_SECRET).update(`${method}:${objectKey}:${expires}`).digest('hex');
  return `http://127.0.0.1:9005/private/${encodeURIComponent(objectKey)}?expires=${expires}&sig=${sig}`;
}

export async function signCentrifugoTokens(userId: string, channel: string) {
  const connToken = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('10m').sign(CENTRIFUGO_SECRET);
  const subToken = await new SignJWT({ sub: userId, channel }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('10m').sign(CENTRIFUGO_SECRET);
  return { connToken, subToken };
}

const INTERNAL_SERVICE_SECRET = new TextEncoder().encode(process.env.INTERNAL_SERVICE_SECRET || 'p4742_internal_service_hmac_secret_2026_isolated');
const seenServiceJtis: Map<string, number> = (globalThis as any).__p4742SeenJtis ?? ((globalThis as any).__p4742SeenJtis = new Map());

export async function signInternalServiceToken(serviceName: string, audience: string, scopeInst?: string, ttlSec = 60) {
  const jti = crypto.randomUUID();
  return await new SignJWT({ svc: serviceName, scope_inst: scopeInst || null })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('skilllinkr-internal-service')
    .setAudience(audience)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(INTERNAL_SERVICE_SECRET);
}

export async function verifyInternalServiceToken(req: Request, expectedAudience: string) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { ok: false as const, status: 401, error: 'Missing service token' };
  try {
    const res = await jwtVerify(token, INTERNAL_SERVICE_SECRET, {
      issuer: 'skilllinkr-internal-service',
      audience: expectedAudience,
    });
    const jti = String(res.payload.jti || '');
    if (!jti) return { ok: false as const, status: 403, error: 'Missing jti' };
    const now = Date.now();
    for (const [k, exp] of seenServiceJtis.entries()) {
      if (exp < now) seenServiceJtis.delete(k);
    }
    if (seenServiceJtis.has(jti)) {
      return { ok: false as const, status: 403, error: 'Replay detected (jti already used)' };
    }
    seenServiceJtis.set(jti, (res.payload.exp || Math.floor(now / 1000) + 60) * 1000);
    return { ok: true as const, claims: res.payload };
  } catch (e: any) {
    return { ok: false as const, status: 403, error: `Invalid service token: ${e.message}` };
  }
}

export async function authenticateAmsKeycloakPassword(email: string, password: string) {
  const res = await fetch(`http://127.0.0.1:18080/realms/skilllinkr-staging/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'skilllinkr-ams',
      username: email,
      password,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    return { ok: false as const, status: 401, error: data.error_description || 'Invalid credentials' };
  }
  return { ok: true as const, tokens: data };
}

