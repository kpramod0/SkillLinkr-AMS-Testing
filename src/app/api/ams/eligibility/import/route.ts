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

  const cycleId = String(body.cycleId || '').trim();
  const records = Array.isArray(body.records) ? body.records : [];
  if (!cycleId || !records.length) {
    return NextResponse.json({ error: 'cycleId and records[] are required' }, { status: 400 });
  }

  const imported = await withTenantTx(auth.user.id, inst, async (c) => {
    let count = 0;
    for (const rec of records.slice(0, 200)) {
      if (!rec?.userId) continue;
      const roleType = rec.roleType === 'faculty' ? 'faculty' : 'student';
      const status = ['eligible', 'ineligible', 'pending'].includes(rec.status) ? rec.status : 'eligible';
      await c.query(
        `INSERT INTO ams_eligibility_records (institution_domain, cycle_id, user_id, role_type, status, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (institution_domain, cycle_id, user_id, role_type)
         DO UPDATE SET status = EXCLUDED.status, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [inst, cycleId, rec.userId, roleType, status, auth.user.id]
      );
      count++;
    }
    return count;
  });

  return NextResponse.json({ ok: true, institution: inst, imported }, { status: 201 });
}
