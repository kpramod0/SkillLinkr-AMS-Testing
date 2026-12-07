import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const users = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, email, full_name, university_domain FROM users WHERE university_domain = $1 ORDER BY email ASC LIMIT 100`,
      [inst]
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, users });
}
