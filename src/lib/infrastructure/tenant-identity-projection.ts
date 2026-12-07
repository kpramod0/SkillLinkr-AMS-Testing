/**
 * Multi-Tenant Architecture Phase 12: Dedicated Database Per University
 * Tenant Identity Projection Service
 *
 * Synchronizes institutional identity projections (institution, external_users, roles)
 * from central Control Plane into a university's dedicated academic database.
 *
 * Invariants:
 * - Projects ONLY actors belonging to the specified institutionId.
 * - Global SUPER_ADMIN is strictly excluded from tenant operational projections.
 * - Idempotent upserts.
 */

import { DatabaseProvider } from './database-provider.interface';
import { pgDb } from '@/lib/pg-db';
import { InfrastructureConfigurationError } from './errors';

export interface IdentitySyncResult {
  institutionSynced: boolean;
  usersSyncedCount: number;
  rolesSyncedCount: number;
}

export class TenantIdentityProjectionService {
  /**
   * Synchronizes identity and role projections for a tenant into its dedicated database
   */
  static async syncProjections(
    institutionId: string,
    provider: DatabaseProvider
  ): Promise<IdentitySyncResult> {
    if (!institutionId || !provider) {
      throw new InfrastructureConfigurationError('Sync requires institutionId and active DatabaseProvider');
    }

    // 1. Fetch institution from Control Plane
    const { data: inst, error: instErr } = await pgDb
      .from('institutions')
      .select('id, name, code, status')
      .eq('id', institutionId)
      .maybeSingle();

    if (instErr || !inst) {
      throw new InfrastructureConfigurationError(`Institution '${institutionId}' not found in Control Plane`);
    }

    // 2. Fetch external users for this institution only
    const { data: users, error: userErr } = await pgDb
      .from('external_users')
      .select('id, main_auth_user_id, institution_id, user_type, verified_email, status')
      .eq('institution_id', institutionId);

    if (userErr) {
      throw new InfrastructureConfigurationError(`Failed to fetch external users: ${userErr.message}`);
    }

    // 3. Fetch academic role assignments for this institution (exclude SUPER_ADMIN)
    const { data: roles, error: roleErr } = await pgDb
      .from('institution_role_assignments')
      .select('id, institution_id, user_id, role, status')
      .eq('institution_id', institutionId)
      .neq('role', 'SUPER_ADMIN');

    if (roleErr) {
      throw new InfrastructureConfigurationError(`Failed to fetch roles: ${roleErr.message}`);
    }

    // 4. Upsert institution projection into dedicated database
    await provider.query(`
      INSERT INTO public.institution_projection (id, name, code, status)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        code = EXCLUDED.code,
        status = EXCLUDED.status;
    `, [inst.id, inst.name, inst.code, inst.status || 'ACTIVE']);

    let usersSynced = 0;
    if (users && users.length > 0) {
      for (const u of users) {
        // Enforce institution constraint
        if (u.institution_id !== institutionId) continue;
        const email = (u as any).verified_email || '';

        await provider.query(`
          INSERT INTO public.external_user_projection (id, main_auth_user_id, institution_id, user_type, email, status)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (id) DO UPDATE SET
            main_auth_user_id = EXCLUDED.main_auth_user_id,
            user_type = EXCLUDED.user_type,
            email = EXCLUDED.email,
            status = EXCLUDED.status;
        `, [u.id, u.main_auth_user_id, institutionId, u.user_type, email, u.status || 'ACTIVE']);
        usersSynced++;
      }
    }

    let rolesSynced = 0;
    if (roles && roles.length > 0) {
      for (const r of roles) {
        if (r.institution_id !== institutionId) continue;
        if (r.role === 'SUPER_ADMIN') continue; // Invariant: Global Super Admin never in tenant DB

        await provider.query(`
          INSERT INTO public.role_projection (id, institution_id, user_id, role, status)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (id) DO UPDATE SET
            role = EXCLUDED.role,
            status = EXCLUDED.status;
        `, [r.id, institutionId, r.user_id, r.role, r.status || 'ACTIVE']);
        rolesSynced++;
      }
    }

    return {
      institutionSynced: true,
      usersSyncedCount: usersSynced,
      rolesSyncedCount: rolesSynced,
    };
  }
}
