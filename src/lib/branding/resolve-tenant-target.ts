import { pgDb } from '@/lib/pg-db';
import type { TenantRequestContext } from '@/lib/tenants/tenant-context';

export async function resolveTenantBrandingTarget(
  context: TenantRequestContext,
  requirePersistent = false
): Promise<{ tenantId: string; institutionId: string }> {
  const tenantId = context.tenantId;
  const institutionId = context.institutionId;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (uuid.test(tenantId) && uuid.test(institutionId)) {
    return { tenantId, institutionId };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AMS tenant lookup timed out')), 250)
      );
      const { data, error } = await Promise.race([
        pgDb.from('tenants')
          .select('id, institution_id')
          .eq('slug', context.tenantSlug)
          .maybeSingle(),
        timeout,
      ]);
      if (!error && data) {
        return { tenantId: data.id, institutionId: data.institution_id };
      }
      if (!error) break;
    } catch {}
  }

  if (requirePersistent) {
    throw new Error('BRANDING_TENANT_UNAVAILABLE: Live AMS tenant could not be resolved. Please retry.');
  }
  return { tenantId, institutionId };
}
