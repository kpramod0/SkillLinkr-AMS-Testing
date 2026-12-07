import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { CostEngineService } from '@/lib/infrastructure/cost/cost-engine-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ams/platform/cost
 * Returns internal cost dashboard metrics and price catalog items.
 * Strictly restricted to Global SUPER_ADMIN.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const { searchParams } = new URL(request.url);
    const view = searchParams.get('view') || 'dashboard';

    if (view === 'catalog') {
      const provider = searchParams.get('provider') || undefined;
      const catalog = await CostEngineService.getCatalog(provider);
      return NextResponse.json({ success: true, catalog });
    }

    const metrics = await CostEngineService.getDashboardMetrics();
    return NextResponse.json({ success: true, metrics });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'COST_ENGINE_ERROR', message: err.message || 'Internal Cost Engine query failed.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/ams/platform/cost
 * Actions: 'ESTIMATE_ONBOARDING', 'CALCULATE_ALLOCATION'
 * Strictly restricted to Global SUPER_ADMIN.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const body = await request.json().catch(() => ({}));
    const action = body.action || 'ESTIMATE_ONBOARDING';

    if (action === 'ESTIMATE_ONBOARDING') {
      const estimate = await CostEngineService.estimateOnboardingCost({
        expectedStudents: Number(body.expectedStudents || 500),
        expectedFaculty: Number(body.expectedFaculty || 30),
        expectedEvaluators: Number(body.expectedEvaluators || 15),
        estimatedStorageGb: Number(body.estimatedStorageGb || 100),
        peakConcurrency: Number(body.peakConcurrency || 60),
        deploymentMode: body.deploymentMode || 'SHARED_DB',
      });
      return NextResponse.json({ success: true, estimate });
    }

    if (action === 'CALCULATE_ALLOCATION') {
      const allocation = CostEngineService.calculateWeightedAllocation({
        totalPoolInvoiceInr: Number(body.totalPoolInvoiceInr || 20000),
        tenants: body.tenants || [],
      });
      return NextResponse.json({ success: true, allocation });
    }

    return NextResponse.json({ error: 'INVALID_ACTION', message: `Action '${action}' is not supported.` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'COST_ENGINE_ERROR', message: err.message || 'Cost engine operation failed.' },
      { status: 500 }
    );
  }
}

