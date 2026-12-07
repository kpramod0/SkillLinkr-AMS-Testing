import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const schemes = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, name, created_at FROM academic_evaluation_schemes ORDER BY created_at DESC LIMIT 50`);
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, schemes });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.name) return NextResponse.json({ error: 'name required' }, { status: 400 });
  const scheme = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions WHERE code = split_part($1,'.',1) LIMIT 1`, [inst]);
    const r = await c.query(
      `INSERT INTO academic_evaluation_schemes (institution_id, name) VALUES ($1, $2) RETURNING id, name, created_at`,
      [instRow.rows[0]?.id || null, String(body.name)]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, scheme }, { status: 201 });
}
