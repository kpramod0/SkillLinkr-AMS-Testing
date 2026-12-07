import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const count = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT count(*)::int AS cnt FROM faculty_profile_edit_windows WHERE status = 'active' AND ends_at > now()`);
    return r.rows[0]?.cnt ?? 0;
  });
  return NextResponse.json({ ok: true, allowed: count > 0, activeWindows: count });
}
