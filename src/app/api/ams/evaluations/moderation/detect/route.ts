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

  const openCases = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT count(*)::int AS cnt FROM moderation_cases WHERE status = 'open'`);
    return r.rows[0].cnt;
  });

  return NextResponse.json({ ok: true, institution: inst, detectedOpenCases: openCases });
}
