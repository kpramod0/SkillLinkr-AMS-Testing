import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const cases = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, cycle_id, submission_id, reason, adjusted_score, status, resolved_at FROM moderation_cases ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ cases });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const modCase = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    const cycRow = await c.query(`SELECT id FROM academic_cycles LIMIT 1`);
    if (body.case_id && body.action === 'resolve') {
      const r = await c.query(
        `UPDATE moderation_cases SET status = 'resolved', adjusted_score = COALESCE($1, adjusted_score), resolved_by = $2, resolved_at = now()
         WHERE id = $3 RETURNING id, status, adjusted_score, resolved_at`,
        [body.adjusted_score ?? null, auth.user.id, body.case_id]
      );
      return r.rows[0];
    }
    const r = await c.query(
      `INSERT INTO moderation_cases (institution_id, cycle_id, submission_id, reason, status)
       VALUES ($1, $2, $3, $4, 'open') RETURNING id, institution_id, cycle_id, submission_id, reason, status`,
      [instRow.rows[0].id, body.cycle_id || cycRow.rows[0].id, body.submission_id, String(body.reason || 'Variance review')]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, moderationCase: modCase }, { status: 201 });
}
