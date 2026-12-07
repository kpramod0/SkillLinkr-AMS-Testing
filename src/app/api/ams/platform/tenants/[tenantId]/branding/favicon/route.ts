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
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No favicon file provided' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const actorContext: BrandingActorContext = {
      actorId: auth.userId || 'super-admin',
      role: 'SUPER_ADMIN',
      isSuperAdmin: true,
    };

    const branding = await TenantBrandingRepository.updateFavicon(tenantId, buffer, actorContext);
    return NextResponse.json({ branding });
  } catch (err: any) {
    const status = mapBrandingErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to upload favicon' }, { status });
  }
}

export async function DELETE(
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
    const branding = await TenantBrandingRepository.removeFavicon(tenantId, actorContext);
    return NextResponse.json({ branding });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to remove favicon' }, { status: mapBrandingErrorToStatus(err) });
  }
}
