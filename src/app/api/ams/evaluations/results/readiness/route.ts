import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const inst = request.nextUrl.searchParams.get('institution_domain') || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) {
    return NextResponse.json({ error: grant.error }, { status: grant.status });
  }

  const projectId = request.nextUrl.searchParams.get('project_id');
  const cycleId = request.nextUrl.searchParams.get('cycle_id');
  if (projectId && !UUID_RE.test(projectId)) {
    return NextResponse.json({ error: 'BAD_REQUEST: Invalid project_id' }, { status: 400 });
  }
  if (cycleId && !UUID_RE.test(cycleId)) {
    return NextResponse.json({ error: 'BAD_REQUEST: Invalid cycle_id' }, { status: 400 });
  }

  try {
    const readiness = await withTenantTx(auth.user.id, inst, async (c) => {
      if (cycleId) {
        const cycCheck = await c.query(
          `SELECT ac.id FROM academic_cycles ac
           JOIN institution_domains idom ON idom.institution_id = ac.institution_id
           WHERE ac.id = $1 AND idom.domain = $2`,
          [cycleId, inst]
        );
        if (!cycCheck.rows.length) {
          throw Object.assign(new Error('NOT_FOUND: Academic cycle not found for institution'), { httpStatus: 404 });
        }
      }

      const subRes = await c.query(
        `SELECT
           COUNT(1) FILTER (WHERE status = 'draft')::int AS draft_count,
           COUNT(1) FILTER (WHERE status IN ('submitted', 'finalized'))::int AS submitted_count,
           COUNT(1) FILTER (WHERE status = 'finalized')::int AS finalized_count
         FROM evaluation_submissions`
      );
      const modRes = await c.query(
        `SELECT COUNT(1)::int AS open_moderation_count FROM moderation_cases WHERE status = 'open'`
      );
      const assignRes = await c.query(
        `SELECT COUNT(1)::int AS total_assignments,
                COUNT(1) FILTER (WHERE status = 'assigned')::int AS pending_assignments
         FROM evaluator_assignments
         WHERE status <> 'revoked'`
      );

      const s = subRes.rows[0] || { draft_count: 0, submitted_count: 0, finalized_count: 0 };
      const openMod = Number(modRes.rows[0]?.open_moderation_count || 0);
      const a = assignRes.rows[0] || { total_assignments: 0, pending_assignments: 0 };
      const ready = Number(s.submitted_count) > 0 && openMod === 0;

      return {
        ready,
        isReady: ready,
        projectId: projectId || null,
        cycleId: cycleId || null,
        institutionDomain: inst,
        draftCount: Number(s.draft_count),
        submittedCount: Number(s.submitted_count),
        finalizedCount: Number(s.finalized_count),
        openModerationCount: openMod,
        totalAssignments: Number(a.total_assignments),
        pendingAssignments: Number(a.pending_assignments),
      };
    });

    return NextResponse.json(readiness);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'INTERNAL_ERROR' }, { status: err.httpStatus || 500 });
  }
}
