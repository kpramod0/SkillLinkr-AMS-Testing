import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: caseId } = await params;
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json().catch(() => ({}));
    const inst = String(body.institutionId || auth.user.university_domain);
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const resolutionType = String(body.resolutionType || 'resolved').trim();
    const reason = String(body.reason || 'Resolved by AMS admin').trim();

    const updated = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `UPDATE moderation_cases
         SET status = $2, reason = $3, resolved_by = $4, resolved_at = now()
         WHERE id = $1
         RETURNING id, status, reason, resolved_by, resolved_at`,
        [caseId, resolutionType === 'locked' ? 'locked' : 'resolved', reason, auth.user.id]
      );
      return r.rows[0] || null;
    });

    if (!updated) return NextResponse.json({ error: 'Moderation case not found' }, { status: 404 });
    return NextResponse.json({ success: true, case: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}
