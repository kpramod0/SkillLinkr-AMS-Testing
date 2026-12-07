import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, withRlsTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (auth.ok) {
    await withRlsTx(auth.user.id, async (c) => {
      await c.query(`SELECT p4741_revoke_own_session()`);
    });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set('p473_kc_token', '', { httpOnly: true, path: '/', maxAge: 0 });
  res.cookies.set('p473_mfa_token', '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
