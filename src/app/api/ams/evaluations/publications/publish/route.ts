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

  const result_version_id = body.result_version_id || body.finalizationId;
  const audience = body.audience;
  if (!result_version_id) return NextResponse.json({ error: 'result_version_id required' }, { status: 400 });

  try {
    const release = await withTenantTx(auth.user.id, inst, async (c) => {
      const rv = await c.query(`SELECT id, institution_id, status FROM evaluation_result_versions WHERE id = $1`, [result_version_id]);
      if (!rv.rows.length) throw Object.assign(new Error('Result version not found'), { httpStatus: 404 });
      if (rv.rows[0].status !== 'finalized') throw Object.assign(new Error('Only finalized versions can be published'), { httpStatus: 409 });

      await c.query(`UPDATE evaluation_result_versions SET status = 'published' WHERE id = $1`, [result_version_id]);
      const rel = await c.query(
        `INSERT INTO academic_evaluation_releases (institution_id, evaluation_version_id, audience, released_by)
         VALUES ($1, $2, $3, $4) RETURNING id, evaluation_version_id, audience, released_at`,
        [rv.rows[0].institution_id, result_version_id, audience || 'student', auth.user.id]
      );
      return rel.rows[0];
    });
    return NextResponse.json({ ok: true, release }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: e.httpStatus || 500 });
  }
}
