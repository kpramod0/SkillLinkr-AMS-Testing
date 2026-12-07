import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: evalId } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const session = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, name, mode FROM evaluation_sessions WHERE id::text = $1`, [evalId]);
    if (!r.rows.length) return null;
    await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, 'admin', 'EVALUATION_PUBLISHED', 'evaluations', $3::jsonb)`,
      [inst, auth.user.id, JSON.stringify({ sessionId: evalId })]
    );
    return r.rows[0];
  });

  if (!session) return NextResponse.json({ error: 'Evaluation session not found' }, { status: 404 });
  return NextResponse.json({ ok: true, published: true, session });
}
