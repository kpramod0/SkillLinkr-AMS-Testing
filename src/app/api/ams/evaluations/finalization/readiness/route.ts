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
    const submittedCount = Number((await c.query(`SELECT count(*) FROM evaluation_submissions WHERE status = 'submitted'`)).rows[0].count);
    const openModCount = Number((await c.query(`SELECT count(*) FROM moderation_cases WHERE status = 'open'`)).rows[0].count);
    const finRes = await c.query(`SELECT id, version_number, status FROM evaluation_result_versions WHERE status = 'finalized' ORDER BY created_at DESC LIMIT 1`);
    const finalizedVersion = finRes.rows[0] || null;
    const ready = submittedCount > 0 && openModCount === 0;
    const blockingReasons: string[] = [];
    if (openModCount > 0) blockingReasons.push(`${openModCount} open moderation case(s)`);
    if (submittedCount === 0 && !finalizedVersion) blockingReasons.push('No submitted evaluations');
    return {
      ready,
      isReady: ready,
      status: ready ? 'READY_TO_FINALIZE' : (finalizedVersion ? 'FINALIZED' : 'NOT_READY'),
      resultVersionNumber: finalizedVersion?.version_number || 1,
      existingFinalizationId: finalizedVersion?.id || null,
      blockingReasons,
      submittedCount,
      openModCount,
    };
  });
  return NextResponse.json(readiness);
}
