import { NextRequest, NextResponse } from 'next/server';
import { requireTenantContext } from '@/lib/tenants/tenant-context';
import { CustomDomainVerificationService } from '@/lib/custom-domains/custom-domain-service';
import { DomainActorContext, mapCustomDomainErrorToStatus } from '@/lib/custom-domains/types';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ hostname: string }> }
) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const { hostname } = await params;
    const actorContext: DomainActorContext = {
      actorId: context.actor.currentAuthUserId || context.actor.mainAuthUserId || 'tenant-actor',
      isSuperAdmin: Boolean(context.actor.isSuperAdmin),
      role: context.actor.isInstitutionAdmin ? 'INSTITUTION_ADMIN' : (context.actor.roles?.[0] || context.actor.userType),
      institutionId: context.institutionId,
    };

    const hostnameRecord = await CustomDomainVerificationService.rotateVerificationToken(
      context.tenantId,
      hostname,
      actorContext
    );

    return NextResponse.json({ hostnameRecord });
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Token rotation failed' }, { status });
  }
}
