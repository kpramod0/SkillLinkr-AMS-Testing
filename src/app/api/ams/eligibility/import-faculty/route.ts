import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json();
  const inst = body.institutionId || auth.user.university_domain;
  const grant = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!grant.ok) return NextResponse.json({ error: grant.error }, { status: grant.status });

  const emails: string[] = Array.isArray(body.emails) ? body.emails : (body.email ? [body.email] : []);
  if (!emails.length) return NextResponse.json({ error: 'No faculty emails provided' }, { status: 400 });
  for (const em of emails) {
    if (!String(em).endsWith(`@${inst}`)) {
      return NextResponse.json({ error: `Cross-institution faculty email rejected: ${em}` }, { status: 403 });
    }
  }
  await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(
      `INSERT INTO audit_logs (actor_id, action, target_id, metadata) VALUES ($1, 'AMS_FACULTY_BULK_IMPORT', $2, $3)`,
      [auth.user.id, inst, JSON.stringify({ count: emails.length, emails })]
    );
  });
  return NextResponse.json({ ok: true, importedCount: emails.length, institutionId: inst });
}
