import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const cycleId = request.nextUrl.searchParams.get('cycle_id');
    const configs = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `SELECT id, institution_domain, cycle_id, name, direct_weight, indirect_weight, threshold_pct, created_by, created_at
         FROM ams_obe_attainment_configs
         WHERE ($1::uuid IS NULL OR cycle_id = $1::uuid)
         ORDER BY created_at DESC`,
        [cycleId || null]
      );
      return r.rows;
    });

    return NextResponse.json({ success: true, institution: inst, configs });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json();
    const inst = body.institutionId || auth.user.university_domain;
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const name = String(body.name || 'Default OBE Config').trim();
    const directWeight = Number(body.directWeight ?? 80);
    const indirectWeight = Number(body.indirectWeight ?? 20);
    const thresholdPct = Number(body.thresholdPct ?? 60);

    const created = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `INSERT INTO ams_obe_attainment_configs (institution_domain, cycle_id, name, direct_weight, indirect_weight, threshold_pct, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, institution_domain, cycle_id, name, direct_weight, indirect_weight, threshold_pct, created_at`,
        [inst, body.cycleId || null, name, directWeight, indirectWeight, thresholdPct, auth.user.id]
      );
      return r.rows[0];
    });

    return NextResponse.json({ success: true, config: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}
