import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const requests = await withTenantTx(auth.user.id, inst, async (c) => (await c.query(`SELECT id, allocation_id, requested_by, change_type, status, created_at FROM academic_roster_change_requests ORDER BY created_at DESC`)).rows);
  return NextResponse.json({ requests });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const request = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    return (await c.query(
      `INSERT INTO academic_roster_change_requests (institution_id, allocation_id, requested_by, change_type) VALUES ($1, $2, $3, $4) RETURNING id, change_type, status`,
      [instRow.rows[0].id, body.allocation_id, auth.user.id, body.change_type || 'add_member']
    )).rows[0];
  });
  return NextResponse.json({ ok: true, request }, { status: 201 });
}
