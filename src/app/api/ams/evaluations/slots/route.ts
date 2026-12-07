import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.sessionId && !body.projectId && !body.slotStartAt) {
    return NextResponse.json({ error: 'BAD_REQUEST: sessionId or slotStartAt required' }, { status: 400 });
  }

  const slot = await withTenantTx(auth.user.id, inst, async () => ({
    id: crypto.randomUUID(),
    sessionId: body.sessionId || null,
    projectId: body.projectId || null,
    slotStartAt: body.slotStartAt || new Date().toISOString(),
    slotEndAt: body.slotEndAt || new Date(Date.now() + 1800000).toISOString(),
    status: 'scheduled',
  }));

  return NextResponse.json({ success: true, slot }, { status: 201 });
}
