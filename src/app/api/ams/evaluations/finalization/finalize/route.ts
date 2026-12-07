import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  try {
    const result = await withTenantTx(auth.user.id, inst, async (c) => {
      const openMod = Number((await c.query(`SELECT count(*) FROM moderation_cases WHERE status = 'open'`)).rows[0].count);
      if (openMod > 0) throw Object.assign(new Error('Open moderation cases block finalization'), { httpStatus: 409 });

      const subs = (await c.query(`SELECT id, total_weighted_score FROM evaluation_submissions WHERE status = 'submitted'`)).rows;
      if (!subs.length) throw Object.assign(new Error('No submitted evaluations to finalize'), { httpStatus: 400 });

      const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
      const cycRow = await c.query(`SELECT id FROM academic_cycles LIMIT 1`);
      const rv = await c.query(
        `INSERT INTO evaluation_result_versions (institution_id, cycle_id, status, finalized_by, finalized_at)
         VALUES ($1, $2, 'finalized', $3, now()) RETURNING id, version_number, status, finalized_at`,
        [instRow.rows[0].id, body.cycle_id || cycRow.rows[0].id, auth.user.id]
      );
      await c.query(`UPDATE evaluation_submissions SET status = 'finalized' WHERE status = 'submitted'`);
      if (body.student_user_id) {
        const score = Number(subs[0].total_weighted_score);
        const grade = score >= 16 ? 'A' : score >= 12 ? 'B' : 'C';
        await c.query(
          `INSERT INTO evaluation_result_students (result_version_id, student_user_id, final_score, grade) VALUES ($1, $2, $3, $4)`,
          [rv.rows[0].id, body.student_user_id, score, grade]
        );
      }
      return rv.rows[0];
    });
    return NextResponse.json({
      ok: true,
      resultVersion: result,
      versionNumber: result.version_number || 1,
      finalizationId: result.id,
    }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: e.httpStatus || 500 });
  }
}
