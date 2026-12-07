import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await context.params;
  const g = await checkGrant(auth.user.id, 'ams', auth.user.university_domain, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const updated = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
    const rel = await c.query(`UPDATE academic_evaluation_releases SET withdrawn_at = now() WHERE id = $1 RETURNING id, evaluation_version_id, withdrawn_at`, [id]);
    if (!rel.rows.length) return null;
    await c.query(`UPDATE evaluation_result_versions SET status = 'withdrawn' WHERE id = $1`, [rel.rows[0].evaluation_version_id]);
    return rel.rows[0];
  });
  if (!updated) return NextResponse.json({ error: 'Release not found or forbidden' }, { status: 404 });
  return NextResponse.json({ ok: true, release: updated });
}
