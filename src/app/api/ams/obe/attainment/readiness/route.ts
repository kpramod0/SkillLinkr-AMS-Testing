import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const counts = await withTenantTx(auth.user.id, inst, async (c) => {
    const cfgs = (await c.query(`SELECT count(*)::int AS cnt FROM ams_obe_attainment_configs`)).rows[0].cnt;
    const psos = (await c.query(`SELECT count(*)::int AS cnt FROM obe_pso_outcomes`)).rows[0].cnt;
    return { configsCount: cfgs, psoCount: psos, ready: cfgs > 0 };
  });

  return NextResponse.json({ ok: true, institution: inst, ...counts });
}
