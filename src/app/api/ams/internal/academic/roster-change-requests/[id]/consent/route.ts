import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, 'STUDENT', 'ROSTER_CHANGE_CONSENTED', 'ACADEMIC', $3::jsonb)`,
      [inst, auth.user.id, JSON.stringify({ requestId: id, consent: body.consent ?? true })]
    );
  });
  return NextResponse.json({ ok: true, id, consented: true });
}
