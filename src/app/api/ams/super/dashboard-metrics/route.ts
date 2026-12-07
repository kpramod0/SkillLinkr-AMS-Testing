import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const metrics = await withTenantTx(auth.user.id, inst, async (c) => {
    const [instRes, cycleRes, auditRes] = await Promise.all([
      c.query(`SELECT count(*)::int AS cnt FROM institutions`),
      c.query(`SELECT count(*)::int AS cnt FROM academic_cycles WHERE status = 'active'`),
      c.query(`SELECT count(*)::int AS cnt FROM ams_audit_events`),
    ]);
    return {
      institutions: instRes.rows[0]?.cnt ?? 0,
      activeCycles: cycleRes.rows[0]?.cnt ?? 0,
      auditEvents: auditRes.rows[0]?.cnt ?? 0,
    };
  });

  return NextResponse.json({
    ok: true,
    institution: inst,
    ...metrics,
  });
}
