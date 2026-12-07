import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, checkGrant, withTenantTx } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await verifyKeycloakUser(request, 'skilllinkr-ams');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const inst = String(body.institutionId || auth.user.university_domain);
  const g = await checkGrant(auth.user.id, 'ams', inst, request);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  if (!body.domain) return NextResponse.json({ error: 'domain required' }, { status: 400 });

  const domainVal = String(body.domain).toLowerCase().trim();
  const dom = await withTenantTx(auth.user.id, inst, async (c) => {
    const existing = await c.query(
      `SELECT id, institution_id, domain, active FROM institution_domains WHERE lower(domain) = $1 LIMIT 1`,
      [domainVal]
    );
    if (existing.rows[0]) {
      const upd = await c.query(
        `UPDATE institution_domains SET active = true WHERE id = $1 RETURNING id, institution_id, domain, active`,
        [existing.rows[0].id]
      );
      return upd.rows[0];
    }
    const r = await c.query(
      `INSERT INTO institution_domains (institution_id, domain, active)
       VALUES ($1, $2, true)
       RETURNING id, institution_id, domain, active`,
      [id, domainVal]
    );
    return r.rows[0];
  });
  return NextResponse.json({ ok: true, domain: dom }, { status: 201 });
}
