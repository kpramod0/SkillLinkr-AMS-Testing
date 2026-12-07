import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const rows = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, faculty_id, max_teams, assigned_teams, updated_at FROM ams_faculty_capacity ORDER BY updated_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, capacities: rows });
}

export async function PUT(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.facultyId) return NextResponse.json({ error: 'facultyId required' }, { status: 400 });
  const saved = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_faculty_capacity (institution_domain, faculty_id, max_teams, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (institution_domain, faculty_id) DO UPDATE SET max_teams = EXCLUDED.max_teams, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING id, faculty_id, max_teams, assigned_teams`,
      [inst, body.facultyId, Number(body.maxTeams ?? 5), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, capacity: saved });
}
