import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });

  const r = await bouncerPool.query(`SELECT id, email FROM users WHERE lower(email) = $1 LIMIT 1`, [email]);
  if (r.rowCount === 0) return NextResponse.json({ error: 'User not found' }, { status: 404 });

  return NextResponse.json({
    ok: true,
    sent: true,
    mode: 'staging_synthetic',
    email,
  });
}
