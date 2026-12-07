import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const actions = await withTenantTx(auth.user.id, inst, async (c) => (await c.query(`SELECT id, framework_id, title, action_plan, status FROM obe_improvement_actions ORDER BY created_at DESC`)).rows);
  return NextResponse.json({ actions });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const g = await checkGrant(auth.user.id, 'ams', auth.user.university_domain, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const action = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    return (await c.query(
      `INSERT INTO obe_improvement_actions (institution_id, framework_id, title, action_plan) VALUES ($1, $2, $3, $4) RETURNING id, title, status`,
      [instRow.rows[0].id, body.framework_id, body.title, body.action_plan || 'Action plan']
    )).rows[0];
  });
  return NextResponse.json({ ok: true, action }, { status: 201 });
}
