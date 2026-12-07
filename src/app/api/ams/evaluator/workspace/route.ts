import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rows = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
    const r = await c.query(
      `SELECT id, institution_id, cycle_id, scheme_id, evaluator_user_id, project_code, status, created_at
       FROM evaluator_assignments
       WHERE evaluator_user_id = $1 AND status <> 'revoked'
       ORDER BY created_at DESC`,
      [auth.user.id]
    );
    return r.rows;
  });

  if (!rows.length) {
    return NextResponse.json({ error: 'EVALUATOR_NOT_AUTHORIZED: No active evaluator assignments' }, { status: 403 });
  }

  const mapped = rows.map((r: any) => ({
    id: r.id,
    institutionName: auth.user.university_domain,
    cycleName: 'Active Cycle',
    projectCode: r.project_code,
    teamName: r.project_code,
    projectDomain: 'Academic',
    componentName: 'Evaluation',
    componentType: 'rubric',
    scoringScope: 'project',
    maximumContribution: 100,
    role: 'evaluator',
    rosterVersion: 1,
    viewFrom: r.created_at,
    evaluationStartAt: r.created_at,
    evaluationEndAt: r.created_at,
    appointmentStatus: 'accepted',
    evaluationStatus: r.status,
    isUpcoming: false,
    isCurrent: r.status === 'assigned',
    isExpired: false,
    isHistorical: r.status === 'submitted',
    canReadMaterials: true,
    canWriteEvaluation: r.status === 'assigned',
    permissions: { canViewProjectSummary: true, canViewFinalReport: true, canViewRepository: true, canViewMilestones: true, canViewProgress: true, canViewPreviousReviews: true },
  }));

  return NextResponse.json({
    evaluator: { email: auth.user.email, status: 'active' },
    workspace: {
      all: mapped,
      upcoming: [],
      current: mapped.filter((x: any) => x.isCurrent),
      submitted: mapped.filter((x: any) => x.isHistorical),
      history: mapped,
    },
  });
}
