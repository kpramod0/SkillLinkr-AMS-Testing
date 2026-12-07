import { NextRequest, NextResponse } from 'next/server';
import { requireTenantContext, validateCycleTenantScope } from '@/lib/tenants/tenant-context';
import { CycleRepository } from '@/lib/repositories/cycle-repository';

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    // Phase 2.1: Only Institution Admin or Super Academic Admin for this institution may transfer cycle ownership
    const isAuthorizedTransferAdmin = context.actor.isInstitutionAdmin || context.actor.roles.includes('SUPER_ACADEMIC_ADMIN');
    if (!isAuthorizedTransferAdmin) {
      return NextResponse.json({ 
        error: 'FORBIDDEN: Only Institution Admins can transfer cycle ownership. Global Super Admins cannot directly transfer university cycles.' 
      }, { status: 403 });
    }

    const body = await request.json();
    const { cycle_id, new_owner_assignment_id, reason, institution_id } = body;

    // Zero Client Trust
    if (institution_id && institution_id !== context.institutionId && !context.actor.isSuperAdmin) {
      return NextResponse.json({ 
        error: 'CROSS_TENANT_ACCESS_DENIED: Supplied institution_id does not match tenant' 
      }, { status: 403 });
    }

    if (!cycle_id || !new_owner_assignment_id || !reason?.trim()) {
      return NextResponse.json({ 
        error: 'cycle_id, new_owner_assignment_id, and transfer reason are required' 
      }, { status: 400 });
    }

    // Phase 4 Object-Level Tenant Scope Validation
    await validateCycleTenantScope(cycle_id, context);

    const result = await CycleRepository.transferOwnership({
      cycleId: cycle_id,
      newOwnerAssignmentId: new_owner_assignment_id,
      reason: reason.trim(),
      actorUserId: context.actor.currentAuthUserId
    });

    return NextResponse.json({ 
      message: 'Cycle ownership transferred successfully', 
      ...result 
    });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json({ error: err.message || 'Failed to transfer cycle ownership' }, { status });
  }
}
