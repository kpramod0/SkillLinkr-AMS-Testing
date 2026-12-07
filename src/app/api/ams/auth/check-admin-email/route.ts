import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });

  const r = await bouncerPool.query(
    `SELECT u.id, u.email, a.role, a.status, a.institution_domain
     FROM users u
     LEFT JOIN ams_institution_admins a ON a.user_id = u.id
     WHERE lower(u.email) = $1
     LIMIT 1`,
    [email]
  );
  const row = r.rows[0];
  if (!row || !row.role) {
    return NextResponse.json({ ok: true, isAdmin: false, exists: Boolean(row) });
  }
  return NextResponse.json({
    ok: true,
    isAdmin: true,
    exists: true,
    role: row.role,
    status: row.status,
    institutionDomain: row.institution_domain,
  });
}
