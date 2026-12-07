import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const versions = await withTenantTx(auth.user.id, inst, async (c) => (await c.query(`SELECT id, cycle_id, version_number, status, finalized_at FROM evaluation_result_versions ORDER BY created_at DESC`)).rows);
  return NextResponse.json({ versions, result: versions[0] || null });
}
