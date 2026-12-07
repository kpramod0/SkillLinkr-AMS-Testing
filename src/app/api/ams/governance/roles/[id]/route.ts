import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const { id } = await params;
  const permissionsUpdate = body.permissions !== undefined
    ? body.permissions
    : body.status !== undefined
      ? { status: body.status, reason: body.reason || null }
      : null;

  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE ams_governance_roles
       SET name = COALESCE($3, name),
           permissions = COALESCE($4::jsonb, permissions)
       WHERE id = $1 AND institution_domain = $2
       RETURNING id, institution_domain, name, permissions, created_by, created_at`,
      [id, inst, body.name ? String(body.name) : null, permissionsUpdate ? JSON.stringify(permissionsUpdate) : null]
    );
    return r.rows[0] || null;
  });

  if (!updated) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, success: true, role: updated, assignment: updated });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const { id } = await params;
  const deleted = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `DELETE FROM ams_governance_roles WHERE id = $1 AND institution_domain = $2 RETURNING id`,
      [id, inst]
    );
    return r.rows[0] || null;
  });

  if (!deleted) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, success: true, deletedId: deleted.id });
}
