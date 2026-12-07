import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const programs = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, department, code, name, created_at FROM academic_programs ORDER BY code ASC`);
    return r.rows;
  });
  return NextResponse.json({ programs });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const code = String(body.code || '').trim();
  const name = String(body.name || '').trim();
  if (!code || !name) return NextResponse.json({ error: 'Missing code or name' }, { status: 400 });

  const program = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    const r = await c.query(
      `INSERT INTO academic_programs (institution_id, department, code, name) VALUES ($1, $2, $3, $4)
       ON CONFLICT (institution_id, code) DO UPDATE SET name = $4 RETURNING id, institution_id, department, code, name`,
      [instRow.rows[0].id, body.department || 'CSE', code, name]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, program }, { status: 201 });
}
