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

  const facultyId = String(body.facultyId || auth.user.id);
  const audit = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, 'AMS_ADMIN', 'FACULTY_MANAGE', 'FACULTY', $3::jsonb)
       RETURNING id`,
      [inst, auth.user.id, JSON.stringify({ facultyId, action: body.action || 'update' })]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, managed: true, auditId: audit.id });
}
