import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.userId || !body.action) {
    return NextResponse.json({ error: 'userId and action required' }, { status: 400 });
  }

  const admin = await withTenantTx(auth.user.id, inst, async (c) => {
    if (body.action === 'revoke') {
      const r = await c.query(
        `UPDATE ams_institution_admins SET status = 'revoked' WHERE user_id = $1 AND institution_domain = $2 RETURNING id, user_id, role, status`,
        [body.userId, inst]
      );
      return r.rows[0] || null;
    }
    const r = await c.query(
      `INSERT INTO ams_institution_admins (institution_domain, user_id, role, status, created_by)
       VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (institution_domain, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'
       RETURNING id, user_id, role, status`,
      [inst, body.userId, String(body.role || 'admin'), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, admin });
}
