import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const g = await checkGrant(auth.user.id, 'ams', auth.user.university_domain, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const po = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    return (await c.query(`INSERT INTO program_outcomes (institution_id, framework_id, code, title) VALUES ($1, $2, $3, $4) RETURNING id, code, title`, [instRow.rows[0].id, body.framework_id, body.code, body.title])).rows[0];
  });
  return NextResponse.json({ ok: true, po }, { status: 201 });
}
