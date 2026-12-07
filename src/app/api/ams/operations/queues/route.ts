import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const queues = await withTenantTx(auth.user.id, inst, async (c) => {
    const pendingMod = Number((await c.query(`SELECT count(*) FROM moderation_cases WHERE status = 'open'`)).rows[0].count);
    const pendingNotifs = Number((await c.query(`SELECT count(*) FROM ams_notification_history WHERE status = 'pending'`)).rows[0].count);
    return { pendingModeration: pendingMod, pendingNotifications: pendingNotifs };
  });
  return NextResponse.json({ queues });
}
