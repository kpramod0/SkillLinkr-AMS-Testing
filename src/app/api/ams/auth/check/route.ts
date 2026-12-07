import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, withRlsTx, adminPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ authenticated: false, error: auth.error }, { status: auth.status });

  const grants = await withRlsTx(auth.user.id, async (c) => {
    const r = await c.query(
      `SELECT scope_id, role, portal FROM portal_grants WHERE user_id = $1 AND portal IN ('ams', 'global_admin') AND revoked_at IS NULL`,
      [auth.user.id]
    );
    return r.rows;
  });

  if (!grants.length) {
    return NextResponse.json({
      authenticated: true,
      user: { id: auth.user.id, email: auth.user.email, university_domain: auth.user.university_domain },
      grants: [],
      access: { isSuperAdmin: false, isAdmin: false, domain: auth.user.university_domain, institutionId: null, institutionName: null, status: 'denied' },
    }, { status: 403 });
  }

  const instRes = await adminPool.query(
    `SELECT i.id, i.name, idom.domain FROM institutions i JOIN institution_domains idom ON idom.institution_id = i.id WHERE idom.domain = $1 LIMIT 1`,
    [auth.user.university_domain]
  );
  const inst = instRes.rows[0] || null;
  const isSuperAdmin = grants.some((g: any) => g.portal === 'global_admin' || g.role === 'super_admin');
  const isAdmin = grants.some((g: any) => g.portal === 'ams');

  return NextResponse.json({
    authenticated: true,
    user: { id: auth.user.id, email: auth.user.email, university_domain: auth.user.university_domain },
    grants,
    access: {
      isSuperAdmin,
      isAdmin,
      isInstitutionAdmin: isAdmin,
      domain: auth.user.university_domain,
      institutionId: inst?.id || null,
      institutionName: inst?.name || auth.user.university_domain,
      status: 'active',
    },
  });
}
