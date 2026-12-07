import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const psos = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, program_id, code, description, created_at FROM obe_pso_outcomes ORDER BY code ASC`);
    return r.rows;
  });

  return NextResponse.json({ ok: true, institution: inst, outcomes: psos });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.programId || !body.code || !body.description) {
    return NextResponse.json({ error: 'programId, code, and description are required' }, { status: 400 });
  }

  const created = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO obe_pso_outcomes (institution_domain, program_id, code, description, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (institution_domain, program_id, code) DO UPDATE SET description = EXCLUDED.description
       RETURNING id, program_id, code, description`,
      [inst, body.programId, String(body.code), String(body.description), auth.user.id]
    );
    return r.rows[0];
  });

  return NextResponse.json({ ok: true, outcome: created }, { status: 201 });
}
