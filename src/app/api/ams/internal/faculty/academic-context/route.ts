import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const context = await withTenantTx(auth.user.id, inst, async (c) => {
    const [cycles, expertise] = await Promise.all([
      c.query(`SELECT id, name, status FROM academic_cycles WHERE status = 'active' LIMIT 10`),
      c.query(`SELECT domains, keywords, max_teams, is_verified FROM faculty_expertise_profiles WHERE faculty_id = $1 LIMIT 1`, [auth.user.id]),
    ]);
    return { activeCycles: cycles.rows, expertise: expertise.rows[0] || null };
  });
  return NextResponse.json({ ok: true, userId: auth.user.id, institution: inst, ...context });
}
