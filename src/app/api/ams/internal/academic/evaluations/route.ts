import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const evaluations = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(`SELECT id, status, total_weighted_score, submitted_at FROM evaluation_submissions ORDER BY submitted_at DESC LIMIT 50`);
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, evaluations });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const audit = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, 'FACULTY', 'INTERNAL_EVALUATION_SUBMITTED', 'EVALUATION', $3::jsonb)
       RETURNING id, created_at`,
      [inst, auth.user.id, JSON.stringify(body)]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, submitted: true, auditId: audit.id }, { status: 201 });
}
