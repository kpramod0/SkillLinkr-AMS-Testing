import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const status = String(body.status || 'active');
  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(`SELECT set_config('app.current_institution', split_part($1, '.', 1), true)`, [inst]);
    const r = await c.query(
      `UPDATE institutions SET status = $2 WHERE id::text = $1 RETURNING id, code, name, status`,
      [id, status]
    );
    return r.rows[0] || null;
  });
  if (!updated) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, institution: updated });
}
