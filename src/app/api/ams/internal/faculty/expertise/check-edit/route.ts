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

  const activeWindow = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, title, ends_at FROM faculty_profile_edit_windows WHERE status = 'active' AND ends_at > now() LIMIT 1`
    );
    return r.rows[0] || null;
  });
  return NextResponse.json({ ok: true, canEdit: Boolean(activeWindow), window: activeWindow });
}
