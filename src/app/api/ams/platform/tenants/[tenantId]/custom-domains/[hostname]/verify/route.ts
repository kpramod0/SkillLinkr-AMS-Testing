import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { CustomDomainVerificationService } from '@/lib/custom-domains/custom-domain-service';
import { DomainActorContext, mapCustomDomainErrorToStatus } from '@/lib/custom-domains/types';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string; hostname: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse || NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tenantId, hostname } = await params;
    const actorContext: DomainActorContext = {
      actorId: auth.userId || 'super-admin',
      isSuperAdmin: true,
      role: 'SUPER_ADMIN',
    };

    const result = await CustomDomainVerificationService.verifyOwnership(
      tenantId,
      hostname,
      actorContext
    );

    return NextResponse.json(result);
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Verification failed' }, { status });
  }
}
