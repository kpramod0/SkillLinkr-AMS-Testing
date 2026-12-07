import { NextRequest, NextResponse } from 'next/server';
import { localDevStore } from '@/lib/repositories/local-dev-store';
import { lookupKnownCollegeByDomain } from '@/lib/constants/known-colleges';
import { bouncerPool } from '@/lib/keycloak-pg';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const domain = searchParams.get('domain')?.toLowerCase().trim();

  if (!domain || !domain.includes('.')) {
    return NextResponse.json({ allowed: false, college: null });
  }

  try {
    const universities = localDevStore.getUniversities();
    for (const u of universities) {
      const hasDomain = (u.domains || []).some(
        (d) => d.domain.toLowerCase() === domain || domain.endsWith('.' + d.domain.toLowerCase())
      );
      if (hasDomain) {
        if (u.status === 'suspended' || u.status === 'SUSPENDED' || u.status === 'inactive' || u.status === 'INACTIVE') {
          return NextResponse.json({
            allowed: false,
            error: 'This university tenant is currently suspended or offboarded.',
            college: null,
          });
        }
        const ent =
          localDevStore.getUniversityEntitlements(domain) ||
          localDevStore.getUniversityEntitlements(u.id) ||
          localDevStore.getUniversityEntitlements(u.code);
        return NextResponse.json({
          allowed: true,
          college: {
            name: u.name,
            city: u.city || '',
            state: u.state || '',
            domain,
          },
          entitlements: ent || null,
        });
      }
    }
  } catch {}

  try {
    const known = lookupKnownCollegeByDomain(domain);
    if (known) {
      const ent =
        localDevStore.getUniversityEntitlements(domain) ||
        localDevStore.getUniversityEntitlements((known as any).code || '');
      return NextResponse.json({
        allowed: true,
        college: {
          name: known.name,
          city: known.city || '',
          state: known.state || '',
          domain,
        },
        entitlements: ent || null,
      });
    }
  } catch {}

  try {
    const res = await bouncerPool.query(
      `SELECT d.domain, d.active, i.id, i.name, i.city, i.state, i.status
       FROM institution_domains d
       JOIN institutions i ON i.id = d.institution_id
       WHERE lower(d.domain) = $1
       LIMIT 1`,
      [domain]
    );
    const row = res.rows[0];
    if (row && row.active && row.status !== 'SUSPENDED' && row.status !== 'INACTIVE') {
      return NextResponse.json({
        allowed: true,
        college: {
          name: row.name || domain,
          city: row.city || '',
          state: row.state || '',
          domain: row.domain,
        },
      });
    }
  } catch {}

  return NextResponse.json({
    allowed: false,
    error: "Your college doesn't exist on SkillLinkr yet. Stay tuned or request your university to join!",
    college: null,
  });
}
