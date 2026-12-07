import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const rows = Array.isArray(body.records) ? body.records : Array.isArray(body.rows) ? body.rows : null;
  if (!rows) {
    return NextResponse.json({ error: 'INVALID_PAYLOAD: records or rows array required' }, { status: 400 });
  }

  const validRows: any[] = [];
  const errors: Array<{ index: number; error: string }> = [];
  rows.forEach((row: any, index: number) => {
    if (!row || typeof row !== 'object' || (!row.email && !row.id && !row.code)) {
      errors.push({ index, error: 'Record must include email, id, or code' });
    } else {
      validRows.push(row);
    }
  });

  return NextResponse.json({
    ok: true,
    institution: inst,
    importType: body.importType || 'generic',
    totalCount: rows.length,
    validCount: validRows.length,
    invalidCount: errors.length,
    errors,
    preview: validRows.slice(0, 20),
  });
}
