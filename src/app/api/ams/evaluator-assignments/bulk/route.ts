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

  const items = Array.isArray(body.assignments) ? body.assignments : [];
  if (!items.length) return NextResponse.json({ error: 'assignments[] required' }, { status: 400 });

  const count = await withTenantTx(auth.user.id, inst, async (c) => {
    let n = 0;
    for (const it of items.slice(0, 100)) {
      if (!it?.panelId || !it?.projectId) continue;
      await c.query(
        `INSERT INTO evaluation_panel_assignments (institution_domain, panel_id, project_id, aggregation_method, assigned_by)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (institution_domain, panel_id, project_id) DO NOTHING`,
        [inst, it.panelId, it.projectId, String(it.aggregationMethod || 'average'), auth.user.id]
      );
      n++;
    }
    return n;
  });
  return NextResponse.json({ ok: true, assigned: count }, { status: 201 });
}
