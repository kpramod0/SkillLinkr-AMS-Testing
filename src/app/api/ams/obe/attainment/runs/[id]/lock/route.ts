import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const inst = String(body.institution_domain || auth.user.university_domain).trim();
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const { id } = await context.params;
  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE obe_attainment_runs SET is_locked = true, locked_at = NOW(), status = 'locked' WHERE id = $1 RETURNING id, status, is_locked, locked_at`,
      [id]
    );
    return r.rows[0] || null;
  });
  if (!updated) return NextResponse.json({ error: 'OBE attainment run not found' }, { status: 404 });
  return NextResponse.json({ ok: true, run: updated });
}
