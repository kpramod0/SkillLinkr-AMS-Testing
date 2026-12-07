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

  if (!body.windowId) return NextResponse.json({ error: 'windowId required' }, { status: 400 });
  const rev = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE faculty_profile_edit_windows SET status = 'revoked' WHERE id::text = $1 RETURNING id, status`,
      [String(body.windowId)]
    );
    return r.rows[0] || null;
  });
  if (!rev) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, window: rev });
}
