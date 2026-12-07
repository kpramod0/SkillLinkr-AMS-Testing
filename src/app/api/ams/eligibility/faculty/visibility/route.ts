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
    const r = await c.query(
      `SELECT id, cycle_id, user_id, status, is_visible, updated_at
       FROM ams_eligibility_records WHERE role_type = 'faculty' ORDER BY updated_at DESC`
    );
    return r.rows;
  });

  return NextResponse.json({ ok: true, institution: inst, faculty: rows });
}

export async function PUT(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.cycleId || !body.userId) return NextResponse.json({ error: 'cycleId and userId required' }, { status: 400 });

  const saved = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_eligibility_records (institution_domain, cycle_id, user_id, role_type, status, is_visible, updated_by, updated_at)
       VALUES ($1, $2, $3, 'faculty', 'eligible', $4, $5, now())
       ON CONFLICT (institution_domain, cycle_id, user_id, role_type)
       DO UPDATE SET is_visible = EXCLUDED.is_visible, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING id, cycle_id, user_id, is_visible, updated_at`,
      [inst, body.cycleId, body.userId, Boolean(body.isVisible ?? true), auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, record: saved });
}
