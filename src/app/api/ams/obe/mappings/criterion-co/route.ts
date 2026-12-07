import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const inst = request.nextUrl.searchParams.get('institutionId') || auth.user.university_domain;
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const sourceId = request.nextUrl.searchParams.get('sourceId');
  const rows = await withTenantTx(auth.user.id, inst, async (c) => {
    if (sourceId) {
      const r = await c.query(
        `SELECT id, institution_domain, mapping_type, source_id, target_id, weight, created_by, created_at
         FROM obe_outcome_mappings
         WHERE mapping_type = 'criterion-co' AND source_id = $1
         ORDER BY created_at DESC`,
        [sourceId]
      );
      return r.rows;
    }
    const r = await c.query(
      `SELECT id, institution_domain, mapping_type, source_id, target_id, weight, created_by, created_at
       FROM obe_outcome_mappings
       WHERE mapping_type = 'criterion-co'
       ORDER BY created_at DESC`
    );
    return r.rows;
  });
  return NextResponse.json({ ok: true, success: true, institution: inst, mappings: rows });
}

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const items: Array<{ sourceId: string; targetId: string; weight?: number }> = Array.isArray(body.mappings)
    ? body.mappings
    : body.sourceId && body.targetId
      ? [{ sourceId: String(body.sourceId), targetId: String(body.targetId), weight: body.weight }]
      : [];

  if (items.length === 0) {
    return NextResponse.json({ error: 'mappings array or sourceId/targetId required' }, { status: 400 });
  }

  const saved = await withTenantTx(auth.user.id, inst, async (c) => {
    const out = [];
    for (const item of items) {
      if (!item.sourceId || !item.targetId) continue;
      const r = await c.query(
        `INSERT INTO obe_outcome_mappings (institution_domain, mapping_type, source_id, target_id, weight, created_by)
         VALUES ($1, 'criterion-co', $2, $3, $4, $5)
         ON CONFLICT (institution_domain, mapping_type, source_id, target_id)
         DO UPDATE SET weight = EXCLUDED.weight, created_by = EXCLUDED.created_by
         RETURNING id, institution_domain, mapping_type, source_id, target_id, weight, created_at`,
        [inst, String(item.sourceId), String(item.targetId), Number(item.weight ?? 1), auth.user.id]
      );
      out.push(r.rows[0]);
    }
    return out;
  });
  return NextResponse.json({ ok: true, success: true, institution: inst, mappings: saved });
}
