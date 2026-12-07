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

  const facultyId = String(body.facultyId || auth.user.id);
  const profile = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO faculty_expertise_profiles (institution_domain, faculty_id, domains, keywords, updated_at)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, now())
       ON CONFLICT (institution_domain, faculty_id)
       DO UPDATE SET domains = EXCLUDED.domains, keywords = EXCLUDED.keywords, updated_at = now()
       RETURNING id, faculty_id, domains, keywords, updated_at`,
      [inst, facultyId, JSON.stringify(body.domains || []), JSON.stringify(body.keywords || [])]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, profile });
}
