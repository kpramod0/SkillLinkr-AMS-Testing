import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const metrics = await withTenantTx(auth.user.id, inst, async (c) => {
    const cycles = Number((await c.query(`SELECT count(*) FROM academic_cycles`)).rows[0].count);
    const schemes = Number((await c.query(`SELECT count(*) FROM academic_evaluation_schemes`)).rows[0].count);
    const sessions = Number((await c.query(`SELECT count(*) FROM evaluation_sessions`)).rows[0].count);
    const programs = Number((await c.query(`SELECT count(*) FROM academic_programs`)).rows[0].count);
    const invitations = Number((await c.query(`SELECT count(*) FROM ams_invitations`)).rows[0].count);
    return { cycles, schemes, sessions, programs, invitations };
  });
  return NextResponse.json({ institution: inst, metrics });
}
