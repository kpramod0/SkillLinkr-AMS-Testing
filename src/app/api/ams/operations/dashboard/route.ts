import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const metrics = await withTenantTx(auth.user.id, inst, async (c) => {
    const cycles = Number((await c.query(`SELECT COUNT(1)::int AS cnt FROM academic_cycles`)).rows[0]?.cnt || 0);
    const assignments = Number((await c.query(`SELECT COUNT(1)::int AS cnt FROM evaluator_assignments WHERE status <> 'revoked'`)).rows[0]?.cnt || 0);
    const submissions = Number((await c.query(`SELECT COUNT(1)::int AS cnt FROM evaluation_submissions`)).rows[0]?.cnt || 0);
    const openModeration = Number((await c.query(`SELECT COUNT(1)::int AS cnt FROM moderation_cases WHERE status = 'open'`)).rows[0]?.cnt || 0);
    const outbox = Number((await c.query(`SELECT COUNT(1)::int AS cnt FROM communication_outbox`)).rows[0]?.cnt || 0);
    return {
      institutionDomain: inst,
      cycles,
      assignments,
      submissions,
      openModeration,
      outboxCount: outbox,
    };
  });

  return NextResponse.json(metrics);
}
