import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const rows = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, cycle_id, scheme_id, evaluator_user_id, project_code, status FROM evaluator_assignments ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ assignments: rows });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const { scheme_id, evaluator_user_id, project_code, cycle_id } = body;
  if (!scheme_id || !evaluator_user_id || !project_code) {
    return NextResponse.json({ error: 'scheme_id, evaluator_user_id, and project_code required' }, { status: 400 });
  }
  const assignment = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    const cycRow = await c.query(`SELECT id FROM academic_cycles LIMIT 1`);
    const r = await c.query(
      `INSERT INTO evaluator_assignments (institution_id, cycle_id, scheme_id, evaluator_user_id, project_code)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, institution_id, cycle_id, scheme_id, evaluator_user_id, project_code, status`,
      [instRow.rows[0].id, cycle_id || cycRow.rows[0].id, scheme_id, evaluator_user_id, String(project_code).trim()]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, assignment }, { status: 201 });
}
