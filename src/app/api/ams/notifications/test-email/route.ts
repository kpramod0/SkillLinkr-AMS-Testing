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

  const toEmail = String(body.toEmail || auth.user.email || 'staging-preview@skilllinkr.local');
  const audit = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, $3, 'NOTIFICATION_TEST_EMAIL', 'NOTIFICATIONS', $4::jsonb)
       RETURNING id, created_at`,
      [inst, auth.user.id, 'AMS_ADMIN', JSON.stringify({ toEmail, mode: 'staging_synthetic' })]
    );
    return r.rows[0];
  });

  return NextResponse.json({
    ok: true,
    preview: true,
    delivered: false,
    mode: 'staging_synthetic',
    toEmail,
    auditId: audit.id,
  });
}
