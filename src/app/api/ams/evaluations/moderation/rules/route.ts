import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const rules = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, institution_id, config_id, rule_code, description, is_active, created_at FROM moderation_rules ORDER BY created_at DESC`);
    return r.rows;
  });
  return NextResponse.json({ rules });
}
