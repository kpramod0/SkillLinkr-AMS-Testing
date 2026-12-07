import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const configs = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, cycle_id, discrepancy_threshold, is_locked, locked_at, created_at FROM moderation_configs ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ configs });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const created = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions WHERE code = $1 LIMIT 1`, [inst]);
    const r = await c.query(
      `INSERT INTO moderation_configs (institution_id, cycle_id, discrepancy_threshold, created_by)
       VALUES ($1, $2, $3, $4) RETURNING id, institution_id, cycle_id, discrepancy_threshold, is_locked, created_at`,
      [instRow.rows[0].id, body.cycle_id || null, Number(body.discrepancy_threshold || 15), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, config: created }, { status: 201 });
}
