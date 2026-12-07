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

  const faculty = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT f.faculty_id, f.domains, f.max_teams, u.full_name, u.email
       FROM faculty_expertise_profiles f
       JOIN users u ON u.id = f.faculty_id
       ORDER BY f.updated_at DESC LIMIT 100`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, options: faculty });
}
