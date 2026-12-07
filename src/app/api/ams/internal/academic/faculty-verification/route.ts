import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const profiles = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, faculty_id, is_verified, updated_at FROM faculty_expertise_profiles ORDER BY updated_at DESC LIMIT 100`);
    return r.rows;
  });
  return NextResponse.json({ ok: true, verifications: profiles });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const facultyId = String(body.facultyId || auth.user.id);
  const row = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO faculty_expertise_profiles (institution_domain, faculty_id, is_verified, updated_at)
       VALUES ($1, $2, true, now())
       ON CONFLICT (institution_domain, faculty_id) DO UPDATE SET is_verified = true, updated_at = now()
       RETURNING id, faculty_id, is_verified`,
      [inst, facultyId]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, verified: true, profile: row });
}
