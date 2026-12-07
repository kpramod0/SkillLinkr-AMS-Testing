/**
 * Multi-Tenant Architecture Phase 3: AMS Academic Module Entitlement Service
 * Security Boundary: Global Super Admin Exclusive Authority for Purchased Modules
 */

import { pgDb } from '@/lib/pg-db';

export const CANONICAL_AMS_MODULES = [
  'STUDENT_DIRECTORY',
  'FACULTY_DIRECTORY',
  'ACADEMIC_CYCLES',
  'ELIGIBILITY',
  'ACADEMIC_TEAMS',
  'SUPERVISORS',
  'MILESTONES',
  'SUBMISSIONS',
  'EXTERNAL_EVALUATORS',
  'PANELS',
  'RUBRICS',
  'MODERATION',
  'RESULTS',
  'OBE',
  'REPORTING',
  'ACCREDITATION',
  'LMS_INTEGRATION',
  'API_ACCESS',
] as const;

export type AmsModuleKey = typeof CANONICAL_AMS_MODULES[number];

export class AmsModuleEntitlementsService {
  /**
   * Fetches all active module entitlements for a tenant
   */
  static async getTenantModules(tenantId: string): Promise<Record<AmsModuleKey, boolean>> {
    const { data, error } = await pgDb
      .from('tenant_ams_modules')
      .select('module_key, enabled')
      .eq('tenant_id', tenantId);

    const result: Record<string, boolean> = {
      STUDENT_DIRECTORY: true,
      FACULTY_DIRECTORY: true,
      ACADEMIC_CYCLES: true,
      ELIGIBILITY: true,
      ACADEMIC_TEAMS: true,
      SUPERVISORS: true,
      MILESTONES: true,
      SUBMISSIONS: true,
      EXTERNAL_EVALUATORS: true,
      PANELS: true,
      RUBRICS: true,
      MODERATION: true,
      RESULTS: true,
      OBE: true,
      REPORTING: true,
      ACCREDITATION: true,
      LMS_INTEGRATION: false,
      API_ACCESS: false,
    };

    if (error || !data) {
      return result as Record<AmsModuleKey, boolean>;
    }

    for (const item of data) {
      result[item.module_key] = item.enabled;
    }

    return result as Record<AmsModuleKey, boolean>;
  }

  /**
   * Toggles an AMS module for a tenant (Global SUPER_ADMIN only)
   */
  static async setTenantModule(params: {
    tenantId: string;
    moduleKey: AmsModuleKey;
    enabled: boolean;
    adminId: string;
  }): Promise<boolean> {
    const { tenantId, moduleKey, enabled, adminId } = params;

    const { error } = await pgDb
      .from('tenant_ams_modules')
      .upsert({
        tenant_id: tenantId,
        module_key: moduleKey,
        enabled,
        configured_by: adminId,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'tenant_id, module_key' });

    if (error) {
      throw new Error(`Failed to update module entitlement for ${moduleKey}: ${error.message}`);
    }

    return true;
  }

  /**
   * Checks whether a module is enabled for a tenant
   */
  static async isModuleEnabled(tenantId: string, moduleKey: AmsModuleKey): Promise<boolean> {
    const modules = await this.getTenantModules(tenantId);
    return modules[moduleKey] ?? false;
  }

  /**
   * Asserts module entitlement server-side; throws 403 error if disabled
   */
  static async assertModuleEnabled(tenantId: string, moduleKey: AmsModuleKey): Promise<void> {
    const enabled = await this.isModuleEnabled(tenantId, moduleKey);
    if (!enabled) {
      const err: any = new Error(`MODULE_NOT_ENABLED: Module '${moduleKey}' is not provisioned for this university.`);
      err.status = 403;
      err.code = 'MODULE_NOT_ENABLED';
      throw err;
    }
  }
}

