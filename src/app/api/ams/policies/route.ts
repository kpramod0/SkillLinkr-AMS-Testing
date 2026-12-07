import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const policies = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, institution_id, name, created_at FROM academic_evaluation_schemes ORDER BY created_at DESC LIMIT 50`
    );
    return r.rows;
  });

  return NextResponse.json({ policies });
}
