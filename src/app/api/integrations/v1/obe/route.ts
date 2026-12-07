import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const data = await withTenantTx(auth.user.id, inst, async (c) => {
    const [mappings, outcomes] = await Promise.all([
      c.query(`SELECT id, mapping_type, source_id, target_id, weight FROM obe_outcome_mappings ORDER BY created_at DESC LIMIT 100`),
      c.query(`SELECT id, code, description FROM obe_pso_outcomes ORDER BY created_at DESC LIMIT 100`),
    ]);
    return { mappings: mappings.rows, psoOutcomes: outcomes.rows };
  });
  return NextResponse.json({ ok: true, institution: inst, ...data });
}
