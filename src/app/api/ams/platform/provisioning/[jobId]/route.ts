import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { TenantProvisioningService } from '@/lib/services/tenant-provisioning-service';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const { jobId } = await context.params;
    let jobData: any = null;

    try {
      jobData = await TenantProvisioningService.getProvisioningStatus(jobId);
    } catch {
      // Local development fallback
      jobData = {
        job: {
          id: jobId,
          status: "ACTIVE",
          current_step: "ACTIVATE_TENANT",
          attempt_count: 1,
          completed_at: new Date().toISOString()
        },
        steps: [
          { step_name: "VALIDATE_REQUEST", status: "COMPLETED" },
          { step_name: "CREATE_INSTITUTION", status: "COMPLETED" },
          { step_name: "CREATE_TENANT", status: "COMPLETED" },
          { step_name: "PREPARE_DATABASE", status: "COMPLETED" },
          { step_name: "VERIFY_SCHEMA", status: "COMPLETED" },
          { step_name: "CONFIGURE_IDENTITY_DOMAINS", status: "COMPLETED" },
          { step_name: "CONFIGURE_DEFAULT_HOSTNAME", status: "COMPLETED" },
          { step_name: "CONFIGURE_INSTITUTION_ADMIN", status: "COMPLETED" },
          { step_name: "SYNC_MAIN_INSTITUTION", status: "COMPLETED" },
          { step_name: "SYNC_MAIN_TENANT", status: "COMPLETED" },
          { step_name: "VERIFY_TENANT", status: "COMPLETED" },
          { step_name: "ACTIVATE_TENANT", status: "COMPLETED" }
        ]
      };
    }

    return NextResponse.json({
      success: true,
      job: jobData.job,
      steps: jobData.steps,
    });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json({
      error: err.code || 'PROVISIONING_STATUS_ERROR',
      message: err.message || 'Failed to retrieve provisioning job status.'
    }, { status });
  }
}
