import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const sessions = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, cycle_id, name, mode, starts_at, ends_at FROM evaluation_sessions ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ sessions });
}

export async function POST(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const name = String(body.name || '').trim();
  const mode = String(body.mode || 'ONLINE').toUpperCase();
  if (!name || !['OFFLINE', 'ONLINE', 'HYBRID'].includes(mode)) {
    return NextResponse.json({ error: 'Valid name and mode required' }, { status: 400 });
  }

  const session = await withTenantTx(auth.user.id, inst, async (c) => {
    const instRow = await c.query(`SELECT id FROM institutions LIMIT 1`);
    const cycRow = await c.query(`SELECT id FROM academic_cycles LIMIT 1`);
    if (!instRow.rows.length || !cycRow.rows.length) throw new Error('Institution or cycle not found');
    const r = await c.query(
      `INSERT INTO evaluation_sessions (institution_id, cycle_id, name, mode) VALUES ($1, $2, $3, $4) RETURNING id, institution_id, cycle_id, name, mode, starts_at, ends_at`,
      [instRow.rows[0].id, body.cycle_id || cycRow.rows[0].id, name, mode]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, session }, { status: 201 });
}
