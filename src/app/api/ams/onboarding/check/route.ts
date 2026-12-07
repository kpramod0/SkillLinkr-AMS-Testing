import { NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const domain = new URL(req.url).searchParams.get('domain')?.toLowerCase().trim() || '';
  if (!domain) return NextResponse.json({ error: 'Missing domain' }, { status: 400 });
  const r = await bouncerPool.query(`SELECT domain, name, registration_mode, is_suspended FROM universities WHERE domain = $1`, [domain]);
  if (!r.rows.length) return NextResponse.json({ found: false }, { status: 404 });
  return NextResponse.json({ found: true, university: r.rows[0] });
}
