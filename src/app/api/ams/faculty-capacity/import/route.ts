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

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return NextResponse.json({ error: 'items[] required' }, { status: 400 });

  const count = await withTenantTx(auth.user.id, inst, async (c) => {
    let n = 0;
    for (const it of items.slice(0, 100)) {
      if (!it?.facultyId) continue;
      await c.query(
        `INSERT INTO ams_faculty_capacity (institution_domain, faculty_id, max_teams, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (institution_domain, faculty_id) DO UPDATE SET max_teams = EXCLUDED.max_teams, updated_at = now()`,
        [inst, it.facultyId, Number(it.maxTeams ?? 5), auth.user.id]
      );
      n++;
    }
    return n;
  });
  return NextResponse.json({ ok: true, imported: count }, { status: 201 });
}
