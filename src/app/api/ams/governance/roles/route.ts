import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const roles = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, name, permissions, created_at FROM ams_governance_roles ORDER BY name ASC`);
    return r.rows;
  });

  return NextResponse.json({ ok: true, institution: inst, roles });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const name = String(body.name || '').trim();
  if (!name) return NextResponse.json({ error: 'Missing role name' }, { status: 400 });

  const role = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_governance_roles (institution_domain, name, permissions, created_by)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (institution_domain, name) DO UPDATE SET permissions = EXCLUDED.permissions
       RETURNING id, name, permissions, created_at`,
      [inst, name, JSON.stringify(body.permissions || []), auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, role }, { status: 201 });
}
