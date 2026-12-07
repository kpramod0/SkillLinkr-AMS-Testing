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

  const records = Array.isArray(body.validRows) ? body.validRows : Array.isArray(body.records) ? body.records : null;
  if (!records) {
    return NextResponse.json({ error: 'INVALID_PAYLOAD: validRows or records array required' }, { status: 400 });
  }

  const audit = await withTenantTx(auth.user.id, inst, async (c) => {
    const r = await c.query(
      `INSERT INTO ams_audit_events (institution_domain, actor_id, actor_role, action, category, metadata)
       VALUES ($1, $2, $3, 'BULK_IMPORT_EXECUTE', 'OPERATIONS', $4::jsonb)
       RETURNING id, created_at`,
      [
        inst,
        auth.user.id,
        'AMS_ADMIN',
        JSON.stringify({
          importType: body.importType || 'generic',
          count: records.length,
          fileMetadata: body.fileMetadata || null,
        }),
      ]
    );
    return r.rows[0];
  });

  return NextResponse.json({
    ok: true,
    success: true,
    institution: inst,
    executedCount: records.length,
    auditId: audit.id,
    createdAt: audit.created_at,
  });
}
