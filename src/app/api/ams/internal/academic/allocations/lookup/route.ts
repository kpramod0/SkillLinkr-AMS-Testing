import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const code = request.nextUrl.searchParams.get('projectIdCode') || request.nextUrl.searchParams.get('code');
  const allocations = await withTenantTx(auth.user.id, inst, async (c) => {
    if (code) {
      const r = await c.query(
        `SELECT id, project_id_code, title, status, created_at FROM academic_projects WHERE project_id_code = $1`,
        [code]
      );
      return r.rows;
    }
    const r = await c.query(
      `SELECT id, project_id_code, title, status, created_at FROM academic_projects ORDER BY created_at DESC LIMIT 50`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, allocations });
}
