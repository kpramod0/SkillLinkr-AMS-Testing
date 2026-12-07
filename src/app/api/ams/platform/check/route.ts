import { NextRequest, NextResponse } from 'next/server';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest) {
  const r = await bouncerPool.query(`SELECT count(*)::int AS cnt FROM institutions`);
  return NextResponse.json({
    ok: true,
    database: 'postgresql',
    institutionsCount: r.rows[0]?.cnt ?? 0,
  });
}
