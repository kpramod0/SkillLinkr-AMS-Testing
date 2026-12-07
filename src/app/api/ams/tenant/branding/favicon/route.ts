import { NextRequest, NextResponse } from 'next/server';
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
  if (msg.startsWith('BRANDING_STORAGE_UNAVAILABLE')) return 503;
  if (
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

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;
    const target = await resolveTenantBrandingTarget(context, true);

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

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No favicon file provided' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const branding = await TenantBrandingRepository.updateFavicon(target.tenantId, buffer, actorContext);

    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to upload favicon' }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;
    const target = await resolveTenantBrandingTarget(context, true);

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

    const branding = await TenantBrandingRepository.removeFavicon(target.tenantId, actorContext);
    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to remove favicon' }, { status });
  }
}
