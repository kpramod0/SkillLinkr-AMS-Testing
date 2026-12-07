import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE ams_institution_admins SET role = COALESCE($2, role), status = COALESCE($3, status)
       WHERE id::text = $1 RETURNING id, role, status`,
      [id, body.role || null, body.status || null]
    );
    return r.rows[0] || null;
  });
  if (!updated) return NextResponse.json({ error: 'Admin not found' }, { status: 404 });
  return NextResponse.json({ ok: true, admin: updated });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const del = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`DELETE FROM ams_institution_admins WHERE id::text = $1 RETURNING id`, [id]);
    return r.rows[0] || null;
  });
  if (!del) return NextResponse.json({ error: 'Admin not found' }, { status: 404 });
  return NextResponse.json({ ok: true, deletedId: del.id });
}
