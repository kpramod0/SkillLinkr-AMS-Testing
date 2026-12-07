import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.submissionId) return NextResponse.json({ error: 'Missing submissionId' }, { status: 400 });

  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE evaluation_submissions SET status = 'draft' WHERE id = $1 RETURNING id, status`,
      [body.submissionId]
    ).catch(() => ({ rows: [] }));
    return r.rows[0] || null;
  });

  if (!updated) return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
  return NextResponse.json({ ok: true, submission: updated });
}
