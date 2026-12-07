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
      `SELECT id, name, university_domain, created_by, created_at FROM teams WHERE university_domain = $1 ORDER BY created_at DESC LIMIT 50`,
      [inst]
    );
    return r.rows;
  });
  return NextResponse.json({ teams: rows, institutionId: inst });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json();
  const inst = body.institutionId || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });
  if (!body.name) return NextResponse.json({ error: 'Missing team name' }, { status: 400 });

  const team = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO teams (name, university_domain, created_by) VALUES ($1, $2, $3) RETURNING id, name, university_domain`,
      [body.name, inst, auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, team }, { status: 201 });
}
