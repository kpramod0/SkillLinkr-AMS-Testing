import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const clients = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, institution_domain, name, client_key, scopes, status, created_at
       FROM integration_clients ORDER BY created_at DESC`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, clients });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.name) return NextResponse.json({ error: 'name required' }, { status: 400 });
  const clientKey = String(body.clientKey || `sk_int_${crypto.randomBytes(8).toString('hex')}`);

  const client = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO integration_clients (institution_domain, name, client_key, scopes, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       RETURNING id, institution_domain, name, client_key, scopes, status, created_at`,
      [inst, String(body.name), clientKey, JSON.stringify(Array.isArray(body.scopes) ? body.scopes : ['read:results']), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, client }, { status: 201 });
}
