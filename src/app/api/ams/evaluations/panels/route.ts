




import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const panels = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, institution_id, cycle_id, scheme_id, evaluator_user_id, project_code, status, created_at
       FROM evaluator_assignments
       WHERE status <> 'revoked'
       ORDER BY created_at DESC LIMIT 50`
    );
    return r.rows;
  });

  return NextResponse.json({ panels });
}
