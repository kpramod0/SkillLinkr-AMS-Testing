/**
 * Multi-Tenant Architecture Phase 13: University-Owned Cloud / BYOC
 * Tenant Projection Reconciliation Service
 *
 * Reconciles central Control Plane identity & role states with local tenant database projections.
 * Invariants:
 * - Strictly excludes Global SUPER_ADMIN.
 * - Prevents cross-institution user leakage.
 * - Deactivates or removes orphaned projection entries.
 */

import { pgDb } from '@/lib/pg-db';
import { DatabaseProvider } from './database-provider.interface';

export interface ReconciliationResult {
  tenantId: string;
  institutionId: string;
  syncedUsers: number;
  deactivatedUsers: number;
  syncedRoles: number;
  deactivatedRoles: number;
  timestamp: string;
}

export class TenantProjectionReconciliationService {
  /**
   * Reconciles projections between central Control Plane and target tenant database
   */
  static async reconcile(
    tenantId: string,
    institutionId: string,
    targetDb: DatabaseProvider
  ): Promise<ReconciliationResult> {
    // 1. Sync / verify institution projection
    const { data: instData, error: instErr } = await pgDb
      .from('institutions')
      .select('id, name, code, status')
      .eq('id', institutionId)
      .single();

    if (instErr || !instData) {
      throw new Error(`Central institution '${institutionId}' not found for projection`);
    }

    await targetDb.query(
      `
      INSERT INTO public.institution_projection (id, name, code, status, synced_at)
      VALUES ($1, $2, $3, $4, now())
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        code = EXCLUDED.code,
        status = EXCLUDED.status,
        synced_at = now();
    `,
      [instData.id, instData.name, instData.code, instData.status]
    );

    // 2. Fetch central external users for this institution (exclude SUPER_ADMIN)
    const { data: centralUsers, error: usersErr } = await pgDb
      .from('external_users')
      .select('id, main_auth_user_id, institution_id, user_type, verified_email, status')
      .eq('institution_id', institutionId);

    if (usersErr) {
      throw new Error(`Failed to fetch central external users: ${usersErr.message}`);
    }

    const validUsers = ((centralUsers || []) as any[]).filter(
      (u: any) => u.user_type !== 'SUPER_ADMIN' && u.user_type !== 'super_admin'
    );
    const validUserIds = new Set(validUsers.map((u: any) => u.id));

    // 3. Upsert valid users into projection
    let syncedUsers = 0;
    for (const u of validUsers) {
      await targetDb.query(
        `
        INSERT INTO public.external_user_projection (id, main_auth_user_id, institution_id, user_type, email, status, synced_at)
        VALUES ($1, $2, $3, $4, $5, $6, now())
        ON CONFLICT (id) DO UPDATE SET
          main_auth_user_id = EXCLUDED.main_auth_user_id,
          user_type = EXCLUDED.user_type,
          email = EXCLUDED.email,
          status = EXCLUDED.status,
          synced_at = now();
      `,
        [u.id, u.main_auth_user_id, u.institution_id, u.user_type, u.verified_email, u.status || 'ACTIVE']
      );
      syncedUsers++;
    }

    // 4. Deactivate orphaned users in target projection
    const existingProjUsers = await targetDb.query(
      'SELECT id FROM public.external_user_projection WHERE status = $1',
      ['ACTIVE']
    );

    let deactivatedUsers = 0;
    for (const row of existingProjUsers.rows) {
      if (!validUserIds.has(row.id)) {
        await targetDb.query(
          'UPDATE public.external_user_projection SET status = $1, synced_at = now() WHERE id = $2',
          ['INACTIVE', row.id]
        );
        deactivatedUsers++;
      }
    }

    // 5. Fetch central role assignments for this institution
    const { data: centralRoles } = await pgDb
      .from('institution_role_assignments')
      .select('id, institution_id, user_id, role, status')
      .eq('institution_id', institutionId);

    const validRoles = ((centralRoles || []) as any[]).filter(
      (r: any) => r.role !== 'SUPER_ADMIN' && r.role !== 'super_admin'
    );
    const validRoleIds = new Set(validRoles.map((r: any) => r.id));

    let syncedRoles = 0;
    for (const r of validRoles) {
      await targetDb.query(
        `
        INSERT INTO public.role_projection (id, institution_id, user_id, role, status, synced_at)
        VALUES ($1, $2, $3, $4, $5, now())
        ON CONFLICT (id) DO UPDATE SET
          role = EXCLUDED.role,
          status = EXCLUDED.status,
          synced_at = now();
      `,
        [r.id, r.institution_id, r.user_id, r.role, r.status || 'ACTIVE']
      );
      syncedRoles++;
    }

    // 6. Deactivate orphaned roles in target projection
    const existingProjRoles = await targetDb.query(
      'SELECT id FROM public.role_projection WHERE status = $1',
      ['ACTIVE']
    );

    let deactivatedRoles = 0;
    for (const row of existingProjRoles.rows) {
      if (!validRoleIds.has(row.id)) {
        await targetDb.query(
          'UPDATE public.role_projection SET status = $1, synced_at = now() WHERE id = $2',
          ['INACTIVE', row.id]
        );
        deactivatedRoles++;
      }
    }

    return {
      tenantId,
      institutionId,
      syncedUsers,
      deactivatedUsers,
      syncedRoles,
      deactivatedRoles,
      timestamp: new Date().toISOString(),
    };
  }
}
