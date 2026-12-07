import crypto from 'crypto';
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

  const title = body.title ? String(body.title) : '';
  const bodyText = body.body ? String(body.body) : body.message ? String(body.message) : '';
  if (!title || !bodyText) {
    return NextResponse.json({ error: 'Title and body are required.' }, { status: 400 });
  }

  const campaignId = crypto.randomUUID();
  const recipientEmail = String(body.recipientEmail || auth.user.email || 'staging-recipient@skilllinkr.local');
  const channel = Array.isArray(body.channels) && body.channels[0] ? String(body.channels[0]) : 'EMAIL';

  const result = await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(`SELECT set_config('app.current_institution', split_part($1, '.', 1), true)`, [inst]);

    const instRow = await c.query(
      `SELECT id FROM institutions WHERE code = split_part($1, '.', 1) OR code = $1 LIMIT 1`,
      [inst]
    );

    let historyRow: any = null;
    if (instRow.rows[0]?.id) {
      const h = await c.query(
        `INSERT INTO ams_notification_history (institution_id, campaign_id, recipient_email, channel, status, sent_at)
         VALUES ($1, $2, $3, $4, 'DISPATCHED_STAGING', now())
         RETURNING id, campaign_id, status, sent_at`,
        [instRow.rows[0].id, campaignId, recipientEmail, channel]
      );
      historyRow = h.rows[0];
    }

    const audit = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, $3, 'NOTIFICATION_SEND', 'NOTIFICATIONS', $4::jsonb)
       RETURNING id`,
      [
        inst,
        auth.user.id,
        'AMS_ADMIN',
        JSON.stringify({ campaignId, title, channel, recipientEmail, historyId: historyRow?.id || null }),
      ]
    );
    return { historyRow, auditId: audit.rows[0].id };
  });

  return NextResponse.json({
    ok: true,
    sent: true,
    institution: inst,
    campaignId,
    historyId: result.historyRow?.id || null,
    auditId: result.auditId,
  });
}
