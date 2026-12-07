import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const allocations = await withTenantTx(auth.user.id, inst, async (c) => (await c.query(`SELECT id, institution_id, cycle_id, project_id_code, faculty_id, main_team_id, team_name_snapshot, status FROM academic_project_allocations ORDER BY allocated_at DESC`)).rows);
  return NextResponse.json({ allocations });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const allocation = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    const cycRow = await c.query(`SELECT id FROM academic_cycles LIMIT 1`);
    return (await c.query(
      `INSERT INTO academic_project_allocations (institution_id, cycle_id, project_id_code, faculty_id, main_team_id, team_name_snapshot)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, project_id_code, status`,
      [instRow.rows[0].id, body.cycle_id || cycRow.rows[0].id, body.project_id_code, body.faculty_id || auth.user.id, body.main_team_id, body.team_name_snapshot || 'Team']
    )).rows[0];
  });
  return NextResponse.json({ ok: true, allocation }, { status: 201 });
}
