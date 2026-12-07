import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, withTenantTx, checkGrant } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'ASSIGNMENT_NOT_FOUND: Invalid assignment ID' }, { status: 404 });
  }

  try {
    const context = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
      const aRes = await c.query(
        `SELECT ea.id, ea.institution_id, ea.cycle_id, ea.scheme_id, ea.evaluator_user_id,
                ea.project_code, ea.status, ea.created_at,
                i.name AS institution_name, ac.name AS cycle_name,
                aes.name AS scheme_name
         FROM evaluator_assignments ea
         JOIN institutions i ON i.id = ea.institution_id
         JOIN institution_domains idom ON idom.institution_id = i.id AND idom.domain = $2
         LEFT JOIN academic_cycles ac ON ac.id = ea.cycle_id
         LEFT JOIN academic_evaluation_schemes aes ON aes.id = ea.scheme_id
         WHERE ea.id = $1 AND ea.evaluator_user_id = $3 AND ea.status <> 'revoked'`,
        [id, auth.user.university_domain, auth.user.id]
      );
      if (!aRes.rows.length) {
        throw new Error('EVALUATOR_NOT_AUTHORIZED: Assignment not found or not assigned to current evaluator');
      }
      const a = aRes.rows[0];

      const critRes = await c.query(
        `SELECT id, name, description, max_marks, display_order
         FROM academic_evaluation_criteria
         WHERE scheme_id = $1
         ORDER BY display_order ASC, created_at ASC`,
        [a.scheme_id]
      );
      const criteria = critRes.rows.map((cr: any) => ({
        id: cr.id,
        name: cr.name,
        description: cr.description,
        maxMarks: Number(cr.max_marks || 100),
        displayOrder: Number(cr.display_order || 1),
        scope: 'GROUP' as const,
      }));
      const rubricMaximum = criteria.reduce((acc: number, cr: any) => acc + cr.maxMarks, 0) || 100;

      const subRes = await c.query(
        `SELECT id, revision_number, status, total_weighted_score, submitted_at
         FROM evaluation_submissions
         WHERE assignment_id = $1
         ORDER BY revision_number DESC LIMIT 1`,
        [a.id]
      );
      let submission: any = null;
      if (subRes.rows.length) {
        const sub = subRes.rows[0];
        const scRes = await c.query(
          `SELECT criterion_id, score, comment FROM evaluation_scores WHERE submission_id = $1`,
          [sub.id]
        );
        submission = {
          id: sub.id,
          revisionNumber: Number(sub.revision_number || 1),
          status: sub.status,
          generalComments: null,
          rawScore: sub.total_weighted_score !== null ? Number(sub.total_weighted_score) : null,
          rubricMaximum,
          normalizedComponentContribution: sub.total_weighted_score !== null ? Number(sub.total_weighted_score) : null,
          submittedAt: sub.status === 'submitted' ? sub.submitted_at : null,
          attendance: [],
          scores: scRes.rows.map((s: any) => ({
            criterionId: s.criterion_id,
            rosterMemberId: null,
            score: Number(s.score),
            comment: s.comment,
          })),
        };
      }

      const isSubmitted = a.status === 'submitted' || submission?.status === 'submitted';
      return {
        assignment: {
          id: a.id,
          institutionId: a.institution_id,
          institutionName: a.institution_name,
          cycleId: a.cycle_id,
          cycleName: a.cycle_name || 'Active Cycle',
          projectId: a.id,
          projectCode: a.project_code,
          teamName: a.project_code,
          projectDomain: 'Academic',
          componentId: a.scheme_id,
          componentName: a.scheme_name || 'Evaluation',
          componentType: 'rubric',
          scoringScope: 'GROUP',
          maximumContribution: 100,
          role: 'evaluator',
          rosterVersion: 1,
          viewFrom: a.created_at,
          evaluationStartAt: a.created_at,
          evaluationEndAt: a.created_at,
          appointmentStatus: 'accepted',
          evaluationStatus: a.status,
          permissions: {
            canViewProjectSummary: true,
            canViewFinalReport: true,
            canViewRepository: true,
            canViewMilestones: true,
            canViewProgress: true,
            canViewPreviousReviews: true,
          },
        },
        timing: {
          isUpcoming: false,
          isCurrent: !isSubmitted,
          isExpired: false,
          isSubmitted,
          canReadMaterials: true,
          canWriteEvaluation: !isSubmitted,
          hasRosterDrift: false,
        },
        roster: [],
        rubric: {
          rubricVersionId: a.scheme_id,
          criteria,
          rubricMaximum,
        },
        submission,
      };
    });

    return NextResponse.json(context);
  } catch (err: any) {
    const isForbidden = err.message?.includes('EVALUATOR_NOT_AUTHORIZED');
    const status = isForbidden ? 403 : 400;
    return NextResponse.json({ error: err.message || 'Failed to load assessment context' }, { status });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // Enforce MFA when submitting/mutating assessment
  const grantCheck = await checkGrant(auth.user.id, 'ams', auth.user.university_domain, request);
  if (!grantCheck.ok) {
    return NextResponse.json({ error: grantCheck.error }, { status: grantCheck.status });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'ASSIGNMENT_NOT_FOUND: Invalid assignment ID' }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || 'DRAFT').toUpperCase();
  if (action !== 'DRAFT' && action !== 'SUBMIT') {
    return NextResponse.json({ error: `INVALID_ACTION: Unknown action '${action}'` }, { status: 400 });
  }

  try {
    const result = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
      const aRes = await c.query(
        `SELECT ea.id, ea.institution_id, ea.scheme_id, ea.status
         FROM evaluator_assignments ea
         JOIN institution_domains idom ON idom.institution_id = ea.institution_id AND idom.domain = $2
         WHERE ea.id = $1 AND ea.evaluator_user_id = $3 AND ea.status <> 'revoked'`,
        [id, auth.user.university_domain, auth.user.id]
      );
      if (!aRes.rows.length) {
        throw new Error('EVALUATOR_NOT_AUTHORIZED: Assignment not found or not assigned to current evaluator');
      }
      const a = aRes.rows[0];
      if (a.status === 'submitted') {
        throw new Error('SUBMISSION_ALREADY_FINAL: Evaluation already submitted');
      }

      const scores: Array<{ criterionId: string; score: number; comment?: string }> = Array.isArray(body.scores) ? body.scores : [];
      const critRows = (await c.query(
        `SELECT id, name, max_marks FROM academic_evaluation_criteria WHERE scheme_id = $1`,
        [a.scheme_id]
      )).rows;
      const critMap = new Map<string, number>(critRows.map((cr: any) => [String(cr.id), Number(cr.max_marks || 100)]));

      for (const s of scores) {
        const val = Number(s.score);
        const maxM = critMap.get(String(s.criterionId)) ?? 100;
        if (!Number.isFinite(val) || val < 0 || val > maxM) {
          throw new Error(`INVALID_SCORE: Score must be between 0 and ${maxM}`);
        }
      }

      if (action === 'SUBMIT') {
        const providedIds = new Set(scores.map(s => String(s.criterionId)));
        for (const cr of critRows) {
          if (!providedIds.has(cr.id)) {
            throw new Error(`VALIDATION_ERROR: Missing required score for criterion '${cr.name}'`);
          }
        }
      }

      const totalScore = scores.reduce((acc, s) => acc + (Number.isFinite(Number(s.score)) ? Number(s.score) : 0), 0);
      const nextStatus = action === 'SUBMIT' ? 'submitted' : 'draft';

      const existingSub = await c.query(
        `SELECT id, status FROM evaluation_submissions WHERE assignment_id = $1 ORDER BY revision_number DESC LIMIT 1`,
        [a.id]
      );
      if (existingSub.rows.length && existingSub.rows[0].status === 'submitted') {
        throw new Error('SUBMISSION_ALREADY_FINAL: Evaluation already submitted');
      }

      let subId: string;
      if (existingSub.rows.length) {
        subId = existingSub.rows[0].id;
        await c.query(
          `UPDATE evaluation_submissions
           SET status = $2::text,
               total_weighted_score = $3,
               submitted_at = CASE WHEN $2::text = 'submitted' THEN NOW() ELSE NULL END
           WHERE id = $1`,
          [subId, nextStatus, totalScore]
        );
        await c.query(`DELETE FROM evaluation_scores WHERE submission_id = $1`, [subId]);
      } else {
        const ins = await c.query(
          `INSERT INTO evaluation_submissions (institution_id, assignment_id, scheme_id, revision_number, status, total_weighted_score, submitted_at)
           VALUES ($1, $2, $3, 1, $4::text, $5, CASE WHEN $4::text = 'submitted' THEN NOW() ELSE NULL END)
           RETURNING id`,
          [a.institution_id, a.id, a.scheme_id, nextStatus, totalScore]
        );
        subId = ins.rows[0].id;
      }

      for (const sc of scores) {
        if (UUID_RE.test(String(sc.criterionId || ''))) {
          await c.query(
            `INSERT INTO evaluation_scores (submission_id, criterion_id, score, weight, comment)
             VALUES ($1, $2, $3, 1, $4)`,
            [subId, sc.criterionId, Number(sc.score || 0), sc.comment || null]
          );
        }
      }

      if (action === 'SUBMIT') {
        await c.query(`UPDATE evaluator_assignments SET status = 'submitted' WHERE id = $1`, [a.id]);
      }

      return { ok: true, submissionId: subId, status: nextStatus, totalWeightedScore: totalScore };
    });

    return NextResponse.json(result);
  } catch (err: any) {
    const isForbidden = err.message?.includes('EVALUATOR_NOT_AUTHORIZED');
    const isConflict = err.message?.includes('SUBMISSION_ALREADY_FINAL');
    const status = isForbidden ? 403 : isConflict ? 409 : 400;
    return NextResponse.json({ error: err.message || 'Assessment operation failed' }, { status });
  }
}
