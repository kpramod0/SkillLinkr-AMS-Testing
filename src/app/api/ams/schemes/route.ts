import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const schemes = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, name, created_at FROM academic_evaluation_schemes ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ schemes });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const name = String(body.name || '').trim();
  if (!name) return NextResponse.json({ error: 'Missing scheme name' }, { status: 400 });

  const scheme = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    if (!instRow.rows.length) throw new Error('Institution not found');
    const r = await c.query(
      `INSERT INTO academic_evaluation_schemes (institution_id, name) VALUES ($1, $2) RETURNING id, institution_id, name, created_at`,
      [instRow.rows[0].id, name]
    );
    if (Array.isArray(body.criteria)) {
      for (let i = 0; i < body.criteria.length; i++) {
        const cr = body.criteria[i];
        await c.query(
          `INSERT INTO academic_evaluation_criteria (scheme_id, name, max_marks, display_order) VALUES ($1, $2, $3, $4)`,
          [r.rows[0].id, String(cr.name), Number(cr.max_marks || 10), i]
        );
      }
    }
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, scheme }, { status: 201 });
}
