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

  const win = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO faculty_profile_edit_windows (institution_domain, title, status, created_by)
       VALUES ($1, $2, 'active', $3)
       RETURNING id, title, status, starts_at, ends_at`,
      [inst, String(body.title || 'Expertise Edit Window'), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, window: win }, { status: 201 });
}
