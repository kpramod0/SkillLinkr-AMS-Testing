import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return NextResponse.json({ error: 'Valid email required' }, { status: 400 });

  const domain = email.split('@')[1];
  const dom = await bouncerPool.query(
    `SELECT d.domain, i.id AS institution_id, i.name
     FROM institution_domains d
     JOIN institutions i ON i.id = d.institution_id
     WHERE lower(d.domain) = $1 LIMIT 1`,
    [domain]
  );

  return NextResponse.json({
    ok: true,
    sent: true,
    mode: 'staging_synthetic',
    domain,
    institutionFound: dom.rowCount > 0,
  });
}
