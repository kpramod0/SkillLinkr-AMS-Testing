import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: configId } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    await c.query(`SELECT set_config('app.current_institution', split_part($1, '.', 1), true)`, [inst]);
    const r = await c.query(
      `UPDATE moderation_configs SET is_locked = true, locked_at = now() WHERE id = $1 RETURNING id, is_locked, locked_at`,
      [configId]
    );
    return r.rows[0] || null;
  });

  if (!updated) return NextResponse.json({ error: 'Moderation config not found' }, { status: 404 });
  return NextResponse.json({ ok: true, config: updated });
}
