import { NextRequest, NextResponse } from 'next/server';
import { verifyKeycloakUser, adminPool } from '@/lib/keycloak-pg';
import { requireTenantContext } from '@/lib/tenants/tenant-context';
import { TenantBrandingRepository } from '@/lib/branding/tenant-branding-repository';
import { BRANDING_ERROR_CODES, BrandingActorContext } from '@/lib/branding/types';
import { resolveTenantBrandingTarget } from '@/lib/branding/resolve-tenant-target';

function mapBrandingErrorToStatus(err: any): number {
  const msg = err?.message || '';
  if (
    msg === BRANDING_ERROR_CODES.BRANDING_FORBIDDEN ||
    msg === BRANDING_ERROR_CODES.BRANDING_TENANT_MISMATCH
  ) {
    return 403;
  }
  if (msg === BRANDING_ERROR_CODES.BRANDING_TENANT_NOT_FOUND) {
    return 404;
  }
  if (msg.startsWith('BRANDING_TENANT_UNAVAILABLE')) return 503;
  if (
    msg === BRANDING_ERROR_CODES.INVALID_BRANDING_COLOR ||
    msg === BRANDING_ERROR_CODES.INVALID_BRANDING_URL ||
    msg === BRANDING_ERROR_CODES.INVALID_BRANDING_EMAIL ||
    msg === BRANDING_ERROR_CODES.INVALID_BRANDING_FILE ||
    msg === BRANDING_ERROR_CODES.BRANDING_FILE_TYPE_NOT_ALLOWED ||
    msg === BRANDING_ERROR_CODES.BRANDING_STORAGE_PATH_INVALID
  ) {
    return 400;
  }
  if (msg === BRANDING_ERROR_CODES.BRANDING_FILE_TOO_LARGE) {
    return 413;
  }
  return 500;
}

export async function GET(request: NextRequest) {
  try {
    const kc = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (kc.ok) {
      const inst = await adminPool.query(
        `SELECT i.id, i.name FROM institutions i JOIN institution_domains idom ON idom.institution_id = i.id WHERE idom.domain = $1 LIMIT 1`,
        [kc.user.university_domain]
      );
      const row = inst.rows[0] || { id: null, name: kc.user.university_domain };
      return NextResponse.json({
        branding: {
          institutionId: row.id,
          institutionName: row.name,
          displayName: row.name,
          primaryColor: '#10b981',
          accentColor: '#059669',
          logoUrl: null,
          faviconUrl: null,
          domain: kc.user.university_domain,
        },
      });
    }

    const { context, errorResponse } = await requireTenantContext(request);
    if (errorResponse) return errorResponse;

    const target = await resolveTenantBrandingTarget(context);
    const branding = await TenantBrandingRepository.getResolvedBranding(target.tenantId);
    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to fetch branding' }, { status });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;
    const target = await resolveTenantBrandingTarget(context, true);

    // Zero Client Trust: client cannot pass tenant_id to override canonical tenant
    const body = await request.json();
    if (body.tenant_id && body.tenant_id !== target.tenantId && !context.actor.isSuperAdmin) {
      return NextResponse.json(
        { error: 'CROSS_TENANT_ACCESS_DENIED: Cannot modify branding for another tenant' },
        { status: 403 }
      );
    }

    const actorContext: BrandingActorContext = {
      actorId: context.actor.currentAuthUserId,
      role: context.actor.isSuperAdmin
        ? 'SUPER_ADMIN'
        : context.actor.isInstitutionAdmin
        ? 'INSTITUTION_ADMIN'
        : context.actor.roles[0] || context.actor.userType.toUpperCase(),
      institutionId: target.institutionId,
      isSuperAdmin: !!context.actor.isSuperAdmin,
    };

    const branding = await TenantBrandingRepository.createOrUpdateBranding(
      target.tenantId,
      body,
      actorContext
    );

    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to update branding' }, { status });
  }
}
