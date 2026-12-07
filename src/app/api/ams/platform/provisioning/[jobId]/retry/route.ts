import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { TenantProvisioningService } from '@/lib/services/tenant-provisioning-service';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const { jobId } = await context.params;
    const job = await TenantProvisioningService.retryProvisioningJob(jobId, auth.userId!);

    return NextResponse.json({
      success: true,
      job,
    });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json({
      error: err.code || 'RETRY_ERROR',
      message: err.message || 'Failed to retry provisioning job.'
    }, { status });
  }
}
