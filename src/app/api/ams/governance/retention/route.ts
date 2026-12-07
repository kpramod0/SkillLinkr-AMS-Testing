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
    const r = await c.query(`SELECT retention_days, updated_at FROM ams_governance_settings WHERE institution_domain = $1`, [inst]);
    return r.rows[0] || { retention_days: 365 };
  });

  return NextResponse.json({ ok: true, institution: inst, retention: row });
}

export async function PUT(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const days = Number(body.retentionDays || 365);
  if (days < 30) return NextResponse.json({ error: 'retentionDays must be >= 30' }, { status: 400 });

  const saved = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_governance_settings (institution_domain, retention_days, updated_by, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (institution_domain) DO UPDATE SET retention_days = EXCLUDED.retention_days, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING institution_domain, retention_days, updated_at`,
      [inst, days, auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, retention: saved });
}
