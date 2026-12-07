import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const reports = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `SELECT id, project_id, submitted_by, title, summary, status, created_at
       FROM academic_progress_reports ORDER BY created_at DESC LIMIT 50`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, institution: inst, reports });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.title) return NextResponse.json({ error: 'title required' }, { status: 400 });
  const report = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO academic_progress_reports (institution_domain, project_id, submitted_by, title, summary, status)
       VALUES ($1, $2, $3, $4, $5, 'submitted')
       RETURNING id, project_id, title, status, created_at`,
      [inst, body.projectId || null, auth.user.id, String(body.title), body.summary ? String(body.summary) : null]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, report }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.id || !body.status) return NextResponse.json({ error: 'id and status required' }, { status: 400 });
  const updated = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `UPDATE academic_progress_reports SET status = $2 WHERE id::text = $1 RETURNING id, status`,
      [String(body.id), String(body.status)]
    );
    return r.rows[0] || null;
  });
  if (!updated) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, report: updated });
}
