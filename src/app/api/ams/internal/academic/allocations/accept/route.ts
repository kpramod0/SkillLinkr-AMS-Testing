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

  const projectIdCode = String(body.projectIdCode || body.project_id_code || '');
  if (!projectIdCode) return NextResponse.json({ error: 'projectIdCode required' }, { status: 400 });

  const project = await withTenantTx(auth.user.id, inst, async (c) => {
    const p = await c.query(
      `INSERT INTO academic_projects (institution_domain, project_id_code, title, supervisor_id, status)
       VALUES ($1, $2, $3, $4, 'active')
       ON CONFLICT (institution_domain, project_id_code) DO UPDATE SET status = 'active'
       RETURNING id, project_id_code, title, status`,
      [inst, projectIdCode, String(body.title || `Project ${projectIdCode}`), auth.user.id]
    );
    await c.query(
      `INSERT INTO academic_project_roster_members (institution_domain, project_id, project_id_code, user_id, role, status)
       VALUES ($1, $2, $3, $4, 'member', 'active')
       ON CONFLICT (institution_domain, project_id_code, user_id) DO UPDATE SET status = 'active'`,
      [inst, p.rows[0].id, projectIdCode, auth.user.id]
    );
    return p.rows[0];
  });
  return NextResponse.json({ ok: true, accepted: true, project });
}
