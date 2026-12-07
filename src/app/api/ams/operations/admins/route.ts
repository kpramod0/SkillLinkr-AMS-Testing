import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const admins = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, institution_domain, user_id, role, status, created_by, created_at
       FROM ams_institution_admins ORDER BY created_at DESC`
    );
    return r.rows;
  });

  return NextResponse.json({ ok: true, institution: inst, admins });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const targetUserId = String(body.userId || '').trim();
  if (!targetUserId) return NextResponse.json({ error: 'Missing userId' }, { status: 400 });

  const admin = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_institution_admins (institution_domain, user_id, role, status, created_by)
       VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (institution_domain, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'
       RETURNING id, institution_domain, user_id, role, status, created_at`,
      [inst, targetUserId, String(body.role || 'admin'), auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, admin }, { status: 201 });
}
