import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { verifyKeycloakUser, checkGrant, withTenantTx, bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json();
  const inst = body.institutionId || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  if (!body.email || !String(body.email).endsWith(`@${inst}`)) {
    return NextResponse.json({ error: 'Cross-institution email rejected' }, { status: 403 });
  }
  const token = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_invitations (token_hash, university_domain, invited_email, expires_at, created_by)
       VALUES ($1, $2, $3, now() + interval '24 hours', $4)
       RETURNING university_domain, invited_email AS email, expires_at`,
      [tokenHash, inst, body.email, auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, invitation: { ...row, token } }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const body = await request.json();
  if (!body.token) return NextResponse.json({ error: 'Missing token' }, { status: 400 });
  const tokenHash = crypto.createHash('sha256').update(String(body.token)).digest('hex');
  const r = await bouncerPool.query(`SELECT * FROM p4741_redeem_ams_invitation($1)`, [tokenHash]);
  const res = r.rows[0];
  if (!res || res.status_code === 404) return NextResponse.json({ error: 'Forged or unknown invitation' }, { status: 404 });
  if (res.status_code === 403) return NextResponse.json({ error: 'Invitation revoked' }, { status: 403 });
  if (res.status_code === 409) return NextResponse.json({ error: 'Invitation already used' }, { status: 409 });
  if (res.status_code === 410) return NextResponse.json({ error: 'Invitation expired' }, { status: 410 });
  return NextResponse.json({ ok: true, university_domain: res.university_domain, email: res.invited_email });
}
