import { NextResponse } from 'next/server';
import { verifyInternalServiceToken, adminPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const svcAuth = await verifyInternalServiceToken(request, 'skilllinkr-ams-internal');
  if (!svcAuth.ok) {
    return NextResponse.json({ error: svcAuth.error }, { status: svcAuth.status });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const cleanEmail = String(body.email || '').toLowerCase().trim();
    const institutionDomain = String(body.institution_domain || '').toLowerCase().trim();
    if (!cleanEmail) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }
    if (svcAuth.claims.scope_inst && institutionDomain && svcAuth.claims.scope_inst !== institutionDomain) {
      return NextResponse.json({ error: 'Cross-institution service request denied' }, { status: 403 });
    }

    const resolvedFullName = String(body.full_name || [body.first_name, body.last_name].filter(Boolean).join(' ') || cleanEmail.split('@')[0]).trim();
    const dept = String(body.department || 'Computer Science').trim();

    await adminPool.query(
      `UPDATE users SET full_name = $1, department = $2, updated_at = now() WHERE lower(email) = lower($3)`,
      [resolvedFullName, dept, cleanEmail]
    );

    return NextResponse.json({ success: true, full_name: resolvedFullName, service: svcAuth.claims.svc });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
