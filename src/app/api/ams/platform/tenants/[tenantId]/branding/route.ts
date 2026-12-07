import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { TenantBrandingRepository } from '@/lib/branding/tenant-branding-repository';
import { BRANDING_ERROR_CODES, BrandingActorContext } from '@/lib/branding/types';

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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse || NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tenantId } = await params;
    const branding = await TenantBrandingRepository.getResolvedBranding(tenantId);
    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to fetch tenant branding' }, { status });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse || NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tenantId } = await params;
    const body = await request.json();

    const actorContext: BrandingActorContext = {
      actorId: auth.userId || 'super-admin',
      role: 'SUPER_ADMIN',
      isSuperAdmin: true,
    };

    const branding = await TenantBrandingRepository.createOrUpdateBranding(
      tenantId,
      body,
      actorContext
    );

    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to update tenant branding' }, { status });
  }
}
