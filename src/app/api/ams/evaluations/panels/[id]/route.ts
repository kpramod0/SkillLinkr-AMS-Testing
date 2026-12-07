import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const assignments = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, panel_id, project_id, aggregation_method FROM evaluation_panel_assignments WHERE panel_id::text = $1`, [id]);
    return r.rows;
  });
  return NextResponse.json({ ok: true, panelId: id, assignments });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(`DELETE FROM evaluation_panel_assignments WHERE panel_id::text = $1`, [id]);
  });
  return NextResponse.json({ ok: true, deletedPanelId: id });
}
