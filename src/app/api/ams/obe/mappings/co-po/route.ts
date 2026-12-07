import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const g = await checkGrant(auth.user.id, 'ams', auth.user.university_domain, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const level = Number(body.correlation_level);
  if (![1, 2, 3].includes(level)) return NextResponse.json({ error: 'correlation_level must be 1, 2, or 3' }, { status: 400 });
  const mapping = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    return (await c.query(`INSERT INTO obe_co_po_mappings (institution_id, co_id, po_id, correlation_level) VALUES ($1, $2, $3, $4) RETURNING id, co_id, po_id, correlation_level`, [instRow.rows[0].id, body.co_id, body.po_id, level])).rows[0];
  });
  return NextResponse.json({ ok: true, mapping }, { status: 201 });
}
