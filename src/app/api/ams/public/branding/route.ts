import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const domain = (request.nextUrl.searchParams.get('domain') || 'mit.edu').toLowerCase().trim();
  const r = await bouncerPool.query(
    `SELECT i.id, i.name, i.code, i.status, d.domain
     FROM institution_domains d
     JOIN institutions i ON i.id = d.institution_id
     WHERE lower(d.domain) = $1
     LIMIT 1`,
    [domain]
  );
  const row = r.rows[0];
  return NextResponse.json({
    ok: true,
    domain,
    branding: row ? { name: row.name, code: row.code, status: row.status } : null,
  });
}
