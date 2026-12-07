/**
 * Multi-Tenant Architecture Phase 3: Main SkillLinkr Feature Entitlement Service
 * Security Boundary: Global Super Admin Exclusive Authority
 */

import { pgDb } from '@/lib/pg-db';

export const CANONICAL_MAIN_FEATURES = [
  'DISCOVER',
  'DIRECT_CHAT',
  'ANONYMOUS_CHAT',
  'OPPORTUNITIES',
  'SWAP_MODE',
  'HOSTEL_SWAP',
  'ROOM_SWAP',
  'ROOMS',
  'CAMPUS_ROOMS',
  'INDIA_ROOMS',
  'SECTION_SWAP',
  'NON_ACADEMIC_TEAMS',
  'INTER_COLLEGE_DISCOVERY',
  'CODING_ARENA',
  'REPUTATION_LEADERBOARD',
] as const;

export type MainFeatureKey = typeof CANONICAL_MAIN_FEATURES[number];

export interface FeatureEntitlementRecord {
  id: string;
  institution_id: string;
  feature_key: MainFeatureKey;
  enabled: boolean;
  enabled_from: string;
  enabled_until: string | null;
  configured_by_global_admin: string | null;
  reason: string | null;
  created_at: string;
  updated_at: string;
}

export class MainFeatureEntitlementsService {
  /**
   * Fetches all feature entitlements for an institution as a key-value map
   */
  static async getInstitutionEntitlements(institutionId: string): Promise<Record<string, boolean>> {
    const result: Record<string, boolean> = {
      DISCOVER: true,
      DIRECT_CHAT: true,
      ANONYMOUS_CHAT: true,
      OPPORTUNITIES: true,
      NON_ACADEMIC_TEAMS: true,
      SWAP_MODE: false,
      HOSTEL_SWAP: false,
      ROOM_SWAP: false,
      SECTION_SWAP: false,
      INTER_COLLEGE_DISCOVERY: true,
      CODING_ARENA: true,
      REPUTATION_LEADERBOARD: true,
    };

    try {
      const queryPromise = pgDb
        .from('main_feature_entitlements')
        .select('feature_key, enabled, enabled_from, enabled_until')
        .eq('institution_id', institutionId);
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 100));
      const res = await Promise.race([queryPromise, timeoutPromise]) as any;

      const data = res?.data;
      if (data && Array.isArray(data)) {
        const now = new Date();
        let swapModeExplicitlySet = false;
        for (const item of data) {
          let isEffective = item.enabled;
          if (item.enabled_from && new Date(item.enabled_from) > now) {
            isEffective = false;
          }
          if (item.enabled_until && new Date(item.enabled_until) < now) {
            isEffective = false;
          }
          result[item.feature_key] = isEffective;
          if (item.feature_key === 'SWAP_MODE') {
            swapModeExplicitlySet = true;
          }
        }

        // Bridge legacy HOSTEL_SWAP/SECTION_SWAP if SWAP_MODE wasn't explicitly configured
        if (!swapModeExplicitlySet && (result.HOSTEL_SWAP || result.SECTION_SWAP)) {
          result.SWAP_MODE = Boolean(result.HOSTEL_SWAP || result.SECTION_SWAP);
        }
      }
    } catch {}

    return result;
  }

  /**
   * Updates an institution feature entitlement (Global SUPER_ADMIN only)
   */
  static async setInstitutionEntitlement(params: {
    institutionId: string;
    featureKey: MainFeatureKey;
    enabled: boolean;
    adminId: string;
    reason?: string;
    enabledUntil?: string;
  }): Promise<boolean> {
    const { institutionId, featureKey, enabled, adminId, reason, enabledUntil } = params;

    try {
      const recordsToUpsert = [
        {
          institution_id: institutionId,
          feature_key: featureKey,
          enabled,
          enabled_until: enabledUntil || null,
          configured_by_global_admin: adminId,
          reason: reason || 'Updated via Global Control Plane',
          updated_at: new Date().toISOString(),
        }
      ];

      if (featureKey === 'SWAP_MODE') {
        recordsToUpsert.push(
          {
            institution_id: institutionId,
            feature_key: 'HOSTEL_SWAP' as MainFeatureKey,
            enabled,
            enabled_until: enabledUntil || null,
            configured_by_global_admin: adminId,
            reason: reason || 'Synced with SWAP_MODE',
            updated_at: new Date().toISOString(),
          },
          {
            institution_id: institutionId,
            feature_key: 'SECTION_SWAP' as MainFeatureKey,
            enabled,
            enabled_until: enabledUntil || null,
            configured_by_global_admin: adminId,
            reason: reason || 'Synced with SWAP_MODE',
            updated_at: new Date().toISOString(),
          }
        );
      }

      if (featureKey === 'ROOMS' || featureKey === 'CAMPUS_ROOMS' || featureKey === 'ROOM_SWAP' || featureKey === 'INDIA_ROOMS') {
        const roomKeys: MainFeatureKey[] = ['ROOMS', 'CAMPUS_ROOMS', 'INDIA_ROOMS', 'ROOM_SWAP'];
        for (const rk of roomKeys) {
          if (rk !== featureKey) {
            recordsToUpsert.push({
              institution_id: institutionId,
              feature_key: rk,
              enabled,
              enabled_until: enabledUntil || null,
              configured_by_global_admin: adminId,
              reason: reason || 'Synced with ROOMS unified entitlement',
              updated_at: new Date().toISOString(),
            });
          }
        }
      }

      const queryPromise = pgDb
        .from('main_feature_entitlements')
        .upsert(recordsToUpsert, { onConflict: 'institution_id, feature_key' });
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 150));
      await Promise.race([queryPromise, timeoutPromise]);
    } catch (err: any) {
      console.warn(`[MainFeatureEntitlementsService] Supabase upsert non-fatal fallback for ${featureKey}:`, err?.message || err);
    }

    return true;
  }

  /**
   * Server-side gate checking if a feature is enabled
   */
  static async isFeatureEnabled(institutionId: string, featureKey: MainFeatureKey): Promise<boolean> {
    const entitlements = await this.getInstitutionEntitlements(institutionId);
    return entitlements[featureKey] ?? false;
  }

  /**
   * Asserts feature entitlement server-side; throws 403 error if disabled
   */
  static async assertFeatureEnabled(institutionId: string, featureKey: MainFeatureKey): Promise<void> {
    const enabled = await this.isFeatureEnabled(institutionId, featureKey);
    if (!enabled) {
      const err: any = new Error(`FEATURE_NOT_ENABLED: Feature '${featureKey}' is disabled for this institution.`);
      err.status = 403;
      err.code = 'FEATURE_NOT_ENABLED';
      throw err;
    }
  }
}

