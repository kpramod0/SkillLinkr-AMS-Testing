import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const hostnames = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT d.id, d.domain, d.active, i.code, i.name
       FROM institution_domains d
       JOIN institutions i ON i.id = d.institution_id
       ORDER BY d.domain ASC LIMIT 100`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, hostnames });
}
