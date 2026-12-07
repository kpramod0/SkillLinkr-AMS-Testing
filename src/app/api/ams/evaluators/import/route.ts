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

  const evaluators = Array.isArray(body.evaluators) ? body.evaluators : [];
  if (!evaluators.length) return NextResponse.json({ error: 'evaluators[] required' }, { status: 400 });

  const imported = await withTenantTx(auth.user.id, inst, async (c) => {
    let n = 0;
    for (const ev of evaluators.slice(0, 100)) {
      if (!ev?.userId) continue;
      await c.query(
        `INSERT INTO ams_institution_admins (institution_domain, user_id, role, status, created_by)
         VALUES ($1, $2, 'evaluator', 'active', $3)
         ON CONFLICT (institution_domain, user_id) DO UPDATE SET role = 'evaluator', status = 'active'`,
        [inst, ev.userId, auth.user.id]
      );
      n++;
    }
    return n;
  });
  return NextResponse.json({ ok: true, imported }, { status: 201 });
}
