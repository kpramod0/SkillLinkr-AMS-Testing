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

  if (!body.email) return NextResponse.json({ error: 'email required' }, { status: 400 });

  const user = await withTenantTx(auth.user.id, inst, async (c) => {
    const existing = await c.query(`SELECT id, email, full_name FROM users WHERE lower(email) = $1 LIMIT 1`, [
      String(body.email).trim().toLowerCase(),
    ]);
    if (existing.rows[0]) return existing.rows[0];
    const audit = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, 'AMS_ADMIN', 'ACADEMIC_USER_ADD', 'OPERATIONS', $3::jsonb)
       RETURNING id`,
      [inst, auth.user.id, JSON.stringify({ email: body.email, role: body.role || 'student' })]
    );
    return { id: audit.rows[0].id, email: String(body.email).trim().toLowerCase(), pendingProvision: true };
  });
  return NextResponse.json({ ok: true, user }, { status: 201 });
}
