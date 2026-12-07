import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const readiness = await withTenantTx(auth.user.id, inst, async (c) => {
    const appts = Number((await c.query(`SELECT count(*) FROM ams_evaluator_appointments`)).rows[0].count);
    const reports = Number((await c.query(`SELECT count(*) FROM ams_audit_reports`)).rows[0].count);
    return { ready: true, evaluatorAppointmentsCount: appts, auditReportsCount: reports };
  });
  return NextResponse.json(readiness);
}
