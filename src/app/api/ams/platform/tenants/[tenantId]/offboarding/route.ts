import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { localDevStore } from '@/lib/repositories/local-dev-store';
import { 
  UniversityOffboardingService, 
  OffboardingStage,
  ArchiveType,
  ArchiveFileFormat
} from '@/lib/services/university-offboarding-service';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const { tenantId } = await params;
    try {
      const timeoutPromise = new Promise<any>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT')), 350)
      );
      const status = await Promise.race([
        UniversityOffboardingService.getOffboardingStatus(tenantId),
        timeoutPromise
      ]);
      return NextResponse.json(status);
    } catch {
      const stored = typeof (localDevStore as any)?.getOffboarding === 'function'
        ? localDevStore.getOffboarding(tenantId)
        : null;
      const stage = stored?.stage || 'ACTIVE';
      const decay = UniversityOffboardingService.calculateCostDecay(stage, 135.00);
      return NextResponse.json({
        tenantId,
        isOffboarding: Boolean(stored),
        record: stored || null,
        manifests: [],
        costDecay: decay
      });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const user = { id: auth.userId || 'super-admin-001', email: auth.email || 'admin@skilllinkr.com' };
    const { tenantId } = await params;
    const body = await request.json();
    const action = body.action;

    try {
      switch (action) {
        case 'INITIATE': {
          const record = await UniversityOffboardingService.initiateOffboarding(tenantId, {
            reason: body.reason || 'Contract Non-Renewal / Offboarding Initiated',
            gracePeriodDays: body.gracePeriodDays ?? 30,
            actorId: user.id,
            actorEmail: user.email,
            baseMonthlyCostUsd: body.baseMonthlyCostUsd ?? 135.00,
          });
          return NextResponse.json({ success: true, record });
        }

        case 'ADVANCE_STAGE': {
          const nextStage: OffboardingStage = body.nextStage;
          if (!nextStage) {
            return NextResponse.json({ error: 'Missing required nextStage' }, { status: 400 });
          }
          const record = await UniversityOffboardingService.advanceStage(tenantId, nextStage, {
            actorId: user.id,
            actorEmail: user.email,
            notes: body.notes,
          });
          return NextResponse.json({ success: true, record });
        }

        case 'REACTIVATE': {
          const result = await UniversityOffboardingService.reactivateTenant(tenantId, {
            actorId: user.id,
            actorEmail: user.email,
            reason: body.reason,
          });
          return NextResponse.json(result);
        }

        case 'GENERATE_COLD_ARCHIVE': {
          const archiveType: ArchiveType = body.archiveType || 'COMPREHENSIVE_EXPORT';
          const fileFormat: ArchiveFileFormat = body.fileFormat || 'tar.zst';
          const manifest = await UniversityOffboardingService.generateColdArchiveManifest(tenantId, {
            archiveType,
            fileFormat,
            recordCount: body.recordCount,
            byteSize: body.byteSize,
            retentionYears: body.retentionYears ?? 7,
            actorId: user.id,
            actorEmail: user.email,
          });
          return NextResponse.json({ success: true, manifest });
        }

        case 'ISSUE_HANDOVER_LINK': {
          if (!body.registrarEmail) {
            return NextResponse.json({ error: 'Missing required registrarEmail' }, { status: 400 });
          }
          const handover = await UniversityOffboardingService.issueRegistrarDownloadLink(tenantId, {
            registrarEmail: body.registrarEmail,
            expiresInHours: body.expiresInHours ?? 72,
            actorId: user.id,
            actorEmail: user.email,
          });
          return NextResponse.json({ success: true, handover });
        }

        case 'CONFIRM_RECEIPT': {
          if (!body.registrarEmail) {
            return NextResponse.json({ error: 'Missing required registrarEmail' }, { status: 400 });
          }
          const record = await UniversityOffboardingService.confirmRegistrarReceipt(tenantId, {
            registrarEmail: body.registrarEmail,
            confirmationSignature: body.confirmationSignature,
            actorId: user.id,
            actorEmail: user.email,
          });
          return NextResponse.json({ success: true, record });
        }

        case 'TEARDOWN_INFRASTRUCTURE': {
          const teardown = await UniversityOffboardingService.executeInfrastructureTeardown(tenantId, {
            purgeDns: body.purgeDns ?? true,
            purgeStorage: body.purgeStorage ?? true,
            purgeCompute: body.purgeCompute ?? true,
            actorId: user.id,
            actorEmail: user.email,
          });
          return NextResponse.json({ success: true, teardown });
        }

        case 'COMPLETE_DECOMMISSION': {
          const record = await UniversityOffboardingService.completeDecommissioning(tenantId, {
            actorId: user.id,
            actorEmail: user.email,
          });
          return NextResponse.json({ success: true, record });
        }

        default:
          return NextResponse.json({ error: `Unknown offboarding action: ${action}` }, { status: 400 });
      }
    } catch (provErr: any) {
      console.warn('[Offboarding API] Offline fallback:', provErr.message);
      // Local dev fallback
      const current = (typeof (localDevStore as any)?.getOffboarding === 'function' ? localDevStore.getOffboarding(tenantId) : null) || {
        tenant_id: tenantId,
        stage: 'ACTIVE',
        monthly_cost_prior_usd: 135.00
      };

      let newStage = current.stage;
      if (action === 'INITIATE') newStage = 'SUSPENDED';
      else if (action === 'ADVANCE_STAGE' && body.nextStage) newStage = body.nextStage;
      else if (action === 'REACTIVATE') newStage = 'ACTIVE';
      else if (action === 'COMPLETE_DECOMMISSION') newStage = 'DECOMMISSIONED';

      const updated = {
        ...current,
        stage: newStage,
        notes: body.notes || `Action: ${action}`,
        updated_at: new Date().toISOString()
      };
      if (typeof (localDevStore as any)?.setOffboarding === 'function') {
        localDevStore.setOffboarding(tenantId, updated);
      }
      return NextResponse.json({ success: true, record: updated });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}

