import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const res = await withTenantTx(auth.user.id, inst, async (c) => {
    const u = await c.query(`SELECT domain, name, registration_mode, is_suspended FROM universities WHERE domain = $1`, [inst]);
    return u.rows[0] || null;
  });
  if (!res) return NextResponse.json({ error: 'University not found or forbidden' }, { status: 403 });
  return NextResponse.json({ ok: true, university: res });
}
