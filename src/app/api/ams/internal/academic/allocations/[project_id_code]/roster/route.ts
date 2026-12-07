import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ project_id_code: string }> }) {
  const { project_id_code } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const members = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT m.id, m.project_id_code, m.user_id, m.role, m.status, u.email, u.full_name
       FROM academic_project_roster_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.project_id_code = $1`,
      [project_id_code]
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, projectIdCode: project_id_code, roster: members });
}
