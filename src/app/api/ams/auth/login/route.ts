import { NextResponse } from 'next/server';
import { authenticateAmsKeycloakPassword, adminPool, signMfaCookie } from '@/lib/keycloak-pg';
import { checkRateLimit } from '@/lib/auth-security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');
    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const rateCheck = checkRateLimit(`ams_login:${email}`, { windowMs: 15 * 60 * 1000, maxAttempts: 20 });
    if (!rateCheck.allowed) {
      return NextResponse.json({ error: 'Too many failed login attempts' }, { status: 429 });
    }

    const authRes = await authenticateAmsKeycloakPassword(email, password);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: 401 });
    }

    const uRes = await adminPool.query(
      `SELECT u.id, u.email, u.university_domain, u.is_suspended,
              EXISTS(SELECT 1 FROM portal_grants pg WHERE pg.user_id = u.id AND pg.portal = 'ams' AND pg.revoked_at IS NULL) AS has_ams_grant,
              EXISTS(SELECT 1 FROM portal_grants pg WHERE pg.user_id = u.id AND pg.portal = 'global_admin' AND pg.revoked_at IS NULL) AS is_super_admin
       FROM users u WHERE lower(u.email) = lower($1)`,
      [email]
    );
    if (!uRes.rows.length || uRes.rows[0].is_suspended || !uRes.rows[0].has_ams_grant) {
      return NextResponse.json({ error: 'AMS access denied or suspended' }, { status: 403 });
    }
    const u = uRes.rows[0];
    const instRes = await adminPool.query(
      `SELECT i.id, i.name FROM institutions i JOIN institution_domains idom ON idom.institution_id = i.id WHERE idom.domain = $1 LIMIT 1`,
      [u.university_domain]
    );

    const res = NextResponse.json({
      success: true,
      user: u,
      session: { access_token: authRes.tokens.access_token, expires_in: authRes.tokens.expires_in },
      access: {
        isSuperAdmin: Boolean(u.is_super_admin),
        isAdmin: Boolean(u.has_ams_grant),
        domain: u.university_domain,
        institutionId: instRes.rows[0]?.id || null,
        institutionName: instRes.rows[0]?.name || u.university_domain,
        status: 'active',
      },
    });
    res.cookies.set('p473_kc_token', authRes.tokens.access_token, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: authRes.tokens.expires_in || 3600,
    });
    res.cookies.set('p473_mfa_token', signMfaCookie(u.id, authRes.tokens.access_token, authRes.tokens.expires_in || 3600), {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: request.url.startsWith('https://'),
      maxAge: authRes.tokens.expires_in || 3600,
    });
    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Login failed' }, { status: 500 });
  }
}
