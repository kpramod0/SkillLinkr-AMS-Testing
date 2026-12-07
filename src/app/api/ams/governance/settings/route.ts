import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const row = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT require_mfa, allow_cross_dept_panels, retention_days FROM ams_governance_settings WHERE institution_domain = $1`, [inst]);
    return r.rows[0] || { require_mfa: true, allow_cross_dept_panels: false, retention_days: 365 };
  });

  return NextResponse.json({ ok: true, institution: inst, settings: row });
}

export async function PUT(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const saved = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_governance_settings (institution_domain, require_mfa, allow_cross_dept_panels, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (institution_domain) DO UPDATE SET
         require_mfa = EXCLUDED.require_mfa,
         allow_cross_dept_panels = EXCLUDED.allow_cross_dept_panels,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()
       RETURNING institution_domain, require_mfa, allow_cross_dept_panels, updated_at`,
      [inst, Boolean(body.requireMfa ?? true), Boolean(body.allowCrossDeptPanels ?? false), auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, settings: saved });
}
