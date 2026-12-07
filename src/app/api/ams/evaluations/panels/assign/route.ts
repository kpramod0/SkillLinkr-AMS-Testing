import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json().catch(() => ({}));
    const inst = String(body.institutionId || auth.user.university_domain);
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const { panelId, projectId, cycleId, aggregationMethod } = body;
    if (!panelId || !projectId) {
      return NextResponse.json({ error: 'Missing panelId or projectId' }, { status: 400 });
    }

    const assignment = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `INSERT INTO evaluation_panel_assignments (institution_domain, panel_id, project_id, cycle_id, aggregation_method, assigned_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (institution_domain, panel_id, project_id)
         DO UPDATE SET aggregation_method = EXCLUDED.aggregation_method, assigned_by = EXCLUDED.assigned_by
         RETURNING id, institution_domain, panel_id, project_id, cycle_id, aggregation_method, created_at`,
        [inst, panelId, projectId, cycleId || null, String(aggregationMethod || 'average'), auth.user.id]
      );
      return r.rows[0];
    });

    return NextResponse.json({ success: true, assignment }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}
