import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const jobs = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, institution_domain, status, payload, created_at
       FROM tenant_provisioning_jobs ORDER BY created_at DESC LIMIT 50`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, jobs });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const job = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO tenant_provisioning_jobs (institution_domain, status, payload, created_by)
       VALUES ($1, 'completed', $2::jsonb, $3)
       RETURNING id, institution_domain, status, created_at`,
      [inst, JSON.stringify(body.payload || body), auth.user.id]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, job }, { status: 201 });
}
