import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { CustomDomainVerificationService } from '@/lib/custom-domains/custom-domain-service';
import { DomainActorContext, mapCustomDomainErrorToStatus } from '@/lib/custom-domains/types';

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
    const actorContext: DomainActorContext = {
      actorId: auth.userId || 'super-admin',
      isSuperAdmin: true,
      role: 'SUPER_ADMIN',
    };

    const hostnames = await CustomDomainVerificationService.listTenantHostnames(tenantId, actorContext);
    return NextResponse.json({ hostnames });
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to list domains' }, { status });
  }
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
    const body = await request.json();
    const hostname = body?.hostname;

    const actorContext: DomainActorContext = {
      actorId: auth.userId || 'super-admin',
      isSuperAdmin: true,
      role: 'SUPER_ADMIN',
    };

    const customDomain = await CustomDomainVerificationService.addCustomDomain(
      tenantId,
      hostname,
      actorContext
    );

    return NextResponse.json({ customDomain }, { status: 201 });
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to add custom domain' }, { status });
  }
}
