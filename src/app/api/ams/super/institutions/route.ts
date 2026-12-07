import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const institutions = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, code, name, status, created_at FROM institutions ORDER BY created_at DESC LIMIT 100`);
    return r.rows;
  });
  return NextResponse.json({ ok: true, institutions });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.name || !body.code) return NextResponse.json({ error: 'name and code required' }, { status: 400 });

  const row = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO institutions (code, name, status)
       VALUES ($1, $2, 'active')
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, code, name, status`,
      [String(body.code).toLowerCase(), String(body.name)]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, institution: row }, { status: 201 });
}
