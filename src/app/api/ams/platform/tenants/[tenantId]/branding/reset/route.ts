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
  return 500;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse || NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tenantId } = await params;
    const actorContext: BrandingActorContext = {
      actorId: auth.userId || 'super-admin',
      role: 'SUPER_ADMIN',
      isSuperAdmin: true,
    };

    const branding = await TenantBrandingRepository.resetBranding(tenantId, actorContext);
    return NextResponse.json({ success: true, branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to reset tenant branding' }, { status });
  }
}
