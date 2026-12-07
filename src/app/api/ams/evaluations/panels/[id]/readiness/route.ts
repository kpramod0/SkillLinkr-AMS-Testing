import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: panelId } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const assignments = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT count(*)::int AS cnt FROM evaluation_panel_assignments WHERE panel_id::text = $1`,
      [panelId]
    );
    return r.rows[0].cnt;
  });

  return NextResponse.json({ ok: true, panelId, ready: true, assignedProjects: assignments });
}
