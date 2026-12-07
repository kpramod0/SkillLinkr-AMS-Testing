import { NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await verifyKeycloakUser(req, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const inst = new URL(req.url).searchParams.get('institution_domain') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const overview = await withTenantTx(auth.user.id, inst, async (c) => {
    const cycles = (await c.query(`SELECT id, name, status FROM academic_cycles`)).rows;
    const submissions = Number((await c.query(`SELECT count(*) FROM evaluation_submissions`)).rows[0].count);
    const releases = Number((await c.query(`SELECT count(*) FROM academic_evaluation_releases WHERE withdrawn_at IS NULL`)).rows[0].count);
    return { cycles, submissions, activeReleases: releases };
  });
  return NextResponse.json({ institution: inst, overview });
}
