import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { verifyKeycloakUser, withTenantTx, adminPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || body.invitationToken || '').trim();
    if (!token) return NextResponse.json({ error: 'Invitation token is required' }, { status: 400 });

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const redeemed = await withTenantTx(auth.user.id, auth.user.university_domain, async (c) => {
      const r = await c.query(`SELECT * FROM p4741_redeem_ams_invitation($1)`, [tokenHash]);
      return r.rows[0];
    });

    if (!redeemed || redeemed.status !== 200) {
      return NextResponse.json({ error: 'Invitation invalid, expired, or already used' }, { status: redeemed?.status || 400 });
    }

    await adminPool.query(
      `INSERT INTO university_affiliations (user_id, university_domain, status, source)
       VALUES ($1, $2, 'active', 'ams_invite')
       ON CONFLICT (user_id, university_domain) DO UPDATE SET status = 'active', updated_at = now()`,
      [auth.user.id, redeemed.university_domain]
    );

    return NextResponse.json({ success: true, university_domain: redeemed.university_domain });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Activation failed' }, { status: 500 });
  }
}
