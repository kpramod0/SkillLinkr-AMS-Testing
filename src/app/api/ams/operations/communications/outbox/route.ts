import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const outbox = await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(`SELECT set_config('app.current_institution', split_part($1, '.', 1), true)`, [inst]);
    const r = await c.query(
      `SELECT id, recipient_email, channel, status, sent_at
       FROM ams_notification_history
       ORDER BY sent_at DESC LIMIT 100`
    );
    return r.rows;
  });

  return NextResponse.json({ ok: true, institution: inst, outbox });
}
