import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const counts = await withTenantTx(auth.user.id, inst, async (c) => {
    const [elig, cap] = await Promise.all([
      c.query(`SELECT count(*)::int AS cnt FROM ams_eligibility_records WHERE role_type = 'faculty'`),
      c.query(`SELECT count(*)::int AS cnt FROM ams_faculty_capacity`),
    ]);
    return { eligibleFaculty: elig.rows[0]?.cnt ?? 0, capacityConfigured: cap.rows[0]?.cnt ?? 0 };
  });
  return NextResponse.json({ ok: true, ready: true, institution: inst, ...counts });
}
