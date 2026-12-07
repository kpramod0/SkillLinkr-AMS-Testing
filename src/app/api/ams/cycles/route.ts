import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export async function GET(request: Request) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const institutionId = new URL(request.url).searchParams.get('institutionId') || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', institutionId, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  const rows = await withTenantTx(auth.user.id, institutionId, async (c) => {
    const r = await c.query(`SELECT domain, name, registration_mode FROM universities WHERE domain = $1`, [institutionId]);
    return r.rows;
  });
  return NextResponse.json({ institution: rows[0] || null, cycles: [{ id: 'cycle-2026', name: 'Spring 2026', institutionId }] });
}

export async function POST(request: Request) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json();
  const institutionId = body.institutionId || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', institutionId, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  await withTenantTx(auth.user.id, institutionId, async (c) => {
    await c.query(
      `INSERT INTO audit_logs (actor_id, action, target_id, metadata) VALUES ($1, 'AMS_CYCLE_WRITE', $2, $3)`,
      [auth.user.id, institutionId, JSON.stringify({ cycleName: body.name || 'Fall 2026' })]
    );
  });
  return NextResponse.json({ ok: true, institutionId });
}
