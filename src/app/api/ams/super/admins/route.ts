import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const admins = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT pg.user_id, u.email, u.full_name, pg.portal, pg.scope_id, pg.role, pg.created_at
       FROM portal_grants pg
       JOIN users u ON u.id = pg.user_id
       WHERE pg.portal = 'ams' AND pg.scope_id = $1 AND pg.revoked_at IS NULL`,
      [inst]
    );
    return r.rows;
  });
  return NextResponse.json({ admins });
}
