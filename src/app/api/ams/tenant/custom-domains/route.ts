import { NextRequest, NextResponse } from 'next/server';
import { requireTenantContext } from '@/lib/tenants/tenant-context';
import { CustomDomainVerificationService } from '@/lib/custom-domains/custom-domain-service';
import { CUSTOM_DOMAIN_ERROR_CODES, DomainActorContext } from '@/lib/custom-domains/types';

function mapCustomDomainErrorToStatus(err: any): number {
  const code = err?.code || err?.message || '';
  if (
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_FORBIDDEN ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_TENANT_MISMATCH
  ) {
    return 403;
  }
  if (code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_NOT_FOUND) {
    return 404;
  }
  if (code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_ALREADY_ASSIGNED) {
    return 409;
  }
  if (
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_RESERVED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_UNVERIFIED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.DEFAULT_HOSTNAME_CANNOT_BE_REMOVED ||
    code === CUSTOM_DOMAIN_ERROR_CODES.DEFAULT_HOSTNAME_CANNOT_BE_MODIFIED
  ) {
    return 400;
  }
  return 500;
}

export async function GET(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request);
    if (errorResponse) return errorResponse;

    const actorContext: DomainActorContext = {
      actorId: context.actor.currentAuthUserId || context.actor.mainAuthUserId || 'tenant-actor',
      isSuperAdmin: Boolean(context.actor.isSuperAdmin),
      role: context.actor.isInstitutionAdmin ? 'INSTITUTION_ADMIN' : (context.actor.roles?.[0] || context.actor.userType),
      institutionId: context.institutionId,
    };

    const hostnames = await CustomDomainVerificationService.listTenantHostnames(
      context.tenantId,
      actorContext
    );
    return NextResponse.json({ hostnames });
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to list domains' }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const hostname = body?.hostname;

    // Zero Client Trust: client cannot pass tenant_id to override canonical tenant
    if (body?.tenant_id && body.tenant_id !== context.tenantId && !context.actor.isSuperAdmin) {
      return NextResponse.json(
        { error: 'CROSS_TENANT_ACCESS_DENIED: Cannot add custom domain for another tenant' },
        { status: 403 }
      );
    }

    const actorContext: DomainActorContext = {
      actorId: context.actor.currentAuthUserId || context.actor.mainAuthUserId || 'tenant-actor',
      isSuperAdmin: Boolean(context.actor.isSuperAdmin),
      role: context.actor.isInstitutionAdmin ? 'INSTITUTION_ADMIN' : (context.actor.roles?.[0] || context.actor.userType),
      institutionId: context.institutionId,
    };

    const customDomain = await CustomDomainVerificationService.addCustomDomain(
      context.tenantId,
      hostname,
      actorContext
    );

    return NextResponse.json({ customDomain }, { status: 201 });
  } catch (err: any) {
    const status = mapCustomDomainErrorToStatus(err);
    return NextResponse.json({ error: err.message || 'Failed to add custom domain' }, { status });
  }
}
