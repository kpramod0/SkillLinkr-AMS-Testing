import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const category = request.nextUrl.searchParams.get('category');
    const action = request.nextUrl.searchParams.get('action');
    const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get('limit') || 50), 1), 200);

    const events = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `SELECT id, institution_domain, actor_id, actor_role, action, category, project_id, cycle_id, metadata, created_at
         FROM ams_audit_events
         WHERE ($1::text IS NULL OR category = $1)
           AND ($2::text IS NULL OR action = $2)
         ORDER BY created_at DESC
         LIMIT $3`,
        [category || null, action || null, limit]
      );
      return r.rows;
    });

    return NextResponse.json({ ok: true, institution: inst, events, total: events.length });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json();
    const inst = body.institutionId || auth.user.university_domain;
    const g = await checkGrant(auth.user.id, 'ams', inst, request);
    if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

    const action = String(body.action || '').trim();
    if (!action) return NextResponse.json({ error: 'Missing action' }, { status: 400 });

    const created = await withTenantTx(auth.user.id, inst, async (c) => {
      const r = await c.query(
        `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, project_id, cycle_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id, institution_domain, actor_id, action, category, created_at`,
        [
          inst,
          auth.user.id,
          String(body.actorRole || 'admin'),
          action,
          String(body.category || 'governance'),
          body.projectId || null,
          body.cycleId || null,
          JSON.stringify(body.metadata || {}),
        ]
      );
      return r.rows[0];
    });

    return NextResponse.json({ ok: true, event: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 });
  }
}
