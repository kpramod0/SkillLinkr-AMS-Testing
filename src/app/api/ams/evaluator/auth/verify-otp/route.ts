import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  const otp = String(body.otp || '').trim();
  if (!email || !otp) return NextResponse.json({ error: 'email and otp required' }, { status: 400 });

  const r = await bouncerPool.query(
    `SELECT u.id, u.email, a.role, a.institution_domain
     FROM users u
     JOIN ams_institution_admins a ON a.user_id = u.id
     WHERE lower(u.email) = $1 AND a.status = 'active'
     LIMIT 1`,
    [email]
  );
  if (r.rowCount === 0) return NextResponse.json({ error: 'Invalid evaluator or OTP' }, { status: 401 });

  return NextResponse.json({
    ok: true,
    verified: true,
    evaluator: r.rows[0],
  });
}
