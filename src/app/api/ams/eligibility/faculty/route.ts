import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  const rows = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, email, full_name, department FROM users WHERE university_domain = $1 ORDER BY updated_at DESC LIMIT 50`,
      [inst]
    );
    return r.rows;
  });
  return NextResponse.json({ faculty: rows, institutionId: inst });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json();
  const inst = body.institutionId || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  if (!body.email || !String(body.email).endsWith(`@${inst}`)) {
    return NextResponse.json({ error: 'Cross-institution or invalid faculty email' }, { status: 403 });
  }
  await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(
      `INSERT INTO audit_logs (actor_id, action, target_id, metadata) VALUES ($1, 'AMS_FACULTY_ELIGIBILITY_IMPORT', $2, $3)`,
      [auth.user.id, body.email, JSON.stringify({ institutionId: inst, role: 'faculty' })]
    );
  });
  return NextResponse.json({ ok: true, email: body.email, institutionId: inst });
}
