import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const universities = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT domain, name, registration_mode, is_suspended FROM universities WHERE domain = $1`, [inst]);
    return r.rows;
  });
  return NextResponse.json({ universities });
}

export async function PATCH(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const inst = String(body.domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  try {
    const updated = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `UPDATE universities SET registration_mode = COALESCE($1, registration_mode) WHERE domain = $2 RETURNING domain, name, registration_mode, is_suspended`,
        [body.registration_mode || null, inst]
      );
      return r.rows[0] || null;
    });
    if (!updated) return NextResponse.json({ error: 'Forbidden or not found' }, { status: 403 });
    return NextResponse.json({ ok: true, university: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 403 });
  }
}
