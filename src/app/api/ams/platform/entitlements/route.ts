import { NextRequest, NextResponse } from 'next/server';
import { requireGlobalSuperAdmin } from '@/lib/auth/control-plane-guard';
import { MainFeatureEntitlementsService, MainFeatureKey } from '@/lib/entitlements/main-feature-entitlements-service';
import { AmsModuleEntitlementsService, AmsModuleKey } from '@/lib/entitlements/ams-module-entitlements-service';
import { localDevStore } from '@/lib/repositories/local-dev-store';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ams/platform/entitlements
 * Returns feature entitlements or AMS module flags.
 * Restricted to Global SUPER_ADMIN.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const { searchParams } = new URL(request.url);
    const institutionId = searchParams.get('institutionId');
    const tenantId = searchParams.get('tenantId');

    if (institutionId) {
      const localEnt = localDevStore.getUniversityEntitlements(institutionId);
      if (localEnt && Object.keys(localEnt).length > 0) {
        return NextResponse.json({ success: true, type: 'MAIN_FEATURES', entitlements: localEnt });
      }

      let entitlements: any = null;
      try {
        entitlements = await MainFeatureEntitlementsService.getInstitutionEntitlements(institutionId);
      } catch {
        entitlements = null;
      }
      const merged = { ...(entitlements || {}), ...(localEnt || {}) };
      localDevStore.setUniversityEntitlements(institutionId, merged);
      return NextResponse.json({ success: true, type: 'MAIN_FEATURES', entitlements: merged });
    }

    if (tenantId) {
      const modules = await AmsModuleEntitlementsService.getTenantModules(tenantId);
      return NextResponse.json({ success: true, type: 'AMS_MODULES', modules });
    }

    return NextResponse.json({ error: 'PARAM_REQUIRED', message: 'institutionId or tenantId is required.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: 'ENTITLEMENT_ERROR', message: err.message }, { status: 500 });
  }
}

/**
 * POST /api/ams/platform/entitlements
 * Toggles an entitlement for an institution or tenant (supports single and bulk updates).
 * Restricted to Global SUPER_ADMIN.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireGlobalSuperAdmin(request);
    if (!auth.authorized) {
      return auth.errorResponse!;
    }

    const body = await request.json().catch(() => ({}));
    const { target, institutionId, tenantId, key, enabled, entitlements, reason } = body;

    // Bulk Main Feature Entitlements update
    if (target === 'MAIN_FEATURE' && institutionId && entitlements && typeof entitlements === 'object') {
      localDevStore.setUniversityEntitlements(institutionId, entitlements);

      // Asynchronously persist to database without blocking response
      (async () => {
        try {
          const promises = Object.entries(entitlements)
            .filter(([_, isEnabled]) => typeof isEnabled === 'boolean')
            .map(([fKey, isEnabled]) =>
              MainFeatureEntitlementsService.setInstitutionEntitlement({
                institutionId,
                featureKey: fKey as MainFeatureKey,
                enabled: Boolean(isEnabled),
                adminId: auth.userId || '00000000-0000-0000-0000-000000000001',
                reason: reason || 'Bulk update from Control Plane UI',
              })
            );
          await Promise.all(promises);
        } catch (err) {
          console.warn('[Entitlements API] Database bulk save fallback:', err);
        }
      })();

      return NextResponse.json({ success: true, updated: entitlements });
    }

    if (target === 'MAIN_FEATURE') {
      if (!institutionId || !key) {
        return NextResponse.json({ error: 'PARAM_REQUIRED', message: 'institutionId and key are required.' }, { status: 400 });
      }

      try {
        await MainFeatureEntitlementsService.setInstitutionEntitlement({
          institutionId,
          featureKey: key as MainFeatureKey,
          enabled: Boolean(enabled),
          adminId: auth.userId!,
          reason,
        });
      } catch {}

      localDevStore.setUniversityEntitlements(institutionId, { [key]: Boolean(enabled) });
      const updated = await MainFeatureEntitlementsService.getInstitutionEntitlements(institutionId);
      return NextResponse.json({ success: true, updated });
    }

    if (target === 'AMS_MODULE') {
      if (!tenantId || !key) {
        return NextResponse.json({ error: 'PARAM_REQUIRED', message: 'tenantId and key are required.' }, { status: 400 });
      }

      await AmsModuleEntitlementsService.setTenantModule({
        tenantId,
        moduleKey: key as AmsModuleKey,
        enabled: Boolean(enabled),
        adminId: auth.userId!,
      });

      const updated = await AmsModuleEntitlementsService.getTenantModules(tenantId);
      return NextResponse.json({ success: true, updated });
    }

    return NextResponse.json({ error: 'INVALID_TARGET', message: "Target must be 'MAIN_FEATURE' or 'AMS_MODULE'." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: 'ENTITLEMENT_ERROR', message: err.message }, { status: 500 });
  }
}

