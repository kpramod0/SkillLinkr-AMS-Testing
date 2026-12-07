import { NextResponse } from 'next/server';
import { verifyKeycloakUser, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const submissions = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, assignment_id, scheme_id, revision_number, status, total_weighted_score, submitted_at FROM evaluation_submissions ORDER BY submitted_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ submissions });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const { assignment_id, scores } = body;
  if (!assignment_id || !Array.isArray(scores) || scores.length === 0) {
    return NextResponse.json({ error: 'assignment_id and scores array required' }, { status: 400 });
  }

  try {
    const result = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
      const aRes = await c.query(`SELECT * FROM evaluator_assignments WHERE id = $1`, [assignment_id]);
      if (!aRes.rows.length) throw Object.assign(new Error('Assignment not found or forbidden'), { httpStatus: 403 });
      const assignment = aRes.rows[0];
      if (assignment.status === 'revoked') throw Object.assign(new Error('Assignment revoked'), { httpStatus: 403 });

      const existingFinal = await c.query(
        `SELECT 1 FROM evaluation_submissions WHERE assignment_id = $1 AND status = 'finalized'`,
        [assignment_id]
      );
      if (existingFinal.rows.length) throw Object.assign(new Error('Evaluation already finalized'), { httpStatus: 409 });

      let weightedSum = 0;
      let totalWeight = 0;
      for (const s of scores) {
        const cr = await c.query(`SELECT max_marks FROM academic_evaluation_criteria WHERE id = $1 AND scheme_id = $2`, [s.criterion_id, assignment.scheme_id]);
        if (!cr.rows.length) throw Object.assign(new Error('Invalid criterion for scheme'), { httpStatus: 400 });
        const maxMarks = Number(cr.rows[0].max_marks);
        const val = Number(s.score);
        const wt = Number(s.weight || 1.0);
        if (val < 0 || val > maxMarks || wt <= 0) throw Object.assign(new Error('Score out of criterion range'), { httpStatus: 400 });
        weightedSum += val * wt;
        totalWeight += wt;
      }
      const totalWeightedScore = Number((totalWeight > 0 ? weightedSum / totalWeight : 0).toFixed(4));

      const subRes = await c.query(
        `INSERT INTO evaluation_submissions (institution_id, assignment_id, scheme_id, status, total_weighted_score)
         VALUES ($1, $2, $3, 'submitted', $4)
         RETURNING id, institution_id, assignment_id, scheme_id, status, total_weighted_score`,
        [assignment.institution_id, assignment_id, assignment.scheme_id, totalWeightedScore]
      );
      const sub = subRes.rows[0];
      for (const s of scores) {
        await c.query(
          `INSERT INTO evaluation_scores (submission_id, criterion_id, score, weight, comment) VALUES ($1, $2, $3, $4, $5)`,
          [sub.id, s.criterion_id, Number(s.score), Number(s.weight || 1.0), s.comment || null]
        );
      }
      await c.query(`UPDATE evaluator_assignments SET status = 'submitted' WHERE id = $1`, [assignment_id]);
      return sub;
    });
    return NextResponse.json({ ok: true, submission: result }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: e.httpStatus || 500 });
  }
}
