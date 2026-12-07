import { pgDb } from '@/lib/pg-db';

export interface DirectoryUser {
  id: string; // external_users.id (UUID)
  main_auth_user_id: string;
  verified_email: string;
  user_type: 'student' | 'faculty';
  institution_id: string;
  status: string;
  faculty_verification_status?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  department?: string | null;
  designation?: string | null;
}

export interface SearchDirectoryOptions {
  query?: string;
  userType?: 'student' | 'faculty' | 'all';
  limit?: number;
  offset?: number;
}

export class DirectoryRepository {
  /**
   * Searches institution users within strict institutional tenant boundary.
   * Zero unbounded scans. Indexed filtering via external_users.
   */
  static async searchInstitutionUsers(
    institutionId: string,
    options: SearchDirectoryOptions = {}
  ): Promise<{ users: DirectoryUser[]; total: number }> {
    if (!institutionId) {
      return { users: [], total: 0 };
    }

    const { query, userType = 'all', limit = 50, offset = 0 } = options;
    const safeLimit = Math.min(Math.max(1, limit), 200);
    const safeOffset = Math.max(0, offset);

    let dbQuery = pgDb
      .from('external_users')
      .select('id, main_auth_user_id, verified_email, user_type, institution_id, status', { count: 'exact' })
      .eq('institution_id', institutionId)
      .eq('status', 'active');

    if (userType && userType !== 'all') {
      dbQuery = dbQuery.eq('user_type', userType);
    }

    if (query && query.trim()) {
      const clean = query.trim().toLowerCase();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
      if (isUuid) {
        dbQuery = dbQuery.or(`id.eq.${clean},main_auth_user_id.eq.${clean}`);
      } else {
        dbQuery = dbQuery.ilike('verified_email', `%${clean}%`);
      }
    }

    dbQuery = dbQuery.range(safeOffset, safeOffset + safeLimit - 1).order('verified_email', { ascending: true });

    const { data, count, error } = await dbQuery;
    if (error || !data) {
      return { users: [], total: 0 };
    }

    // Attach faculty verification status for faculty members
    const facultyIds = data.filter((u: any) => u.user_type === 'faculty').map((u: any) => u.id);
    const verifMap = new Map<string, string>();
    if (facultyIds.length > 0) {
      const { data: verifs } = await pgDb
        .from('faculty_verifications')
        .select('faculty_id, status')
        .in('faculty_id', facultyIds);
      if (verifs) {
        for (const v of verifs) {
          verifMap.set(v.faculty_id, v.status);
        }
      }
    }

    const users: DirectoryUser[] = data.map((u: any) => ({
      id: u.id,
      main_auth_user_id: u.main_auth_user_id,
      verified_email: u.verified_email,
      user_type: u.user_type,
      institution_id: u.institution_id,
      status: u.status,
      faculty_verification_status: u.user_type === 'faculty' ? (verifMap.get(u.id) || 'unverified') : null
    }));

    return { users, total: count || users.length };
  }

  /**
   * Resolves a student by identifier within strict institution scope.
   */
  static async findStudent(institutionId: string, identifier: string): Promise<DirectoryUser | null> {
    if (!institutionId || !identifier) return null;
    const clean = identifier.trim().toLowerCase();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

    let query = pgDb
      .from('external_users')
      .select('id, main_auth_user_id, verified_email, user_type, institution_id, status')
      .eq('institution_id', institutionId)
      .eq('user_type', 'student')
      .eq('status', 'active');

    if (isUuid) {
      query = query.or(`id.eq.${clean},main_auth_user_id.eq.${clean}`);
    } else {
      query = query.ilike('verified_email', clean);
    }

    const { data: rows } = await query.limit(1);
    const data = rows?.[0];
    if (!data) return null;

    return {
      id: data.id,
      main_auth_user_id: data.main_auth_user_id,
      verified_email: data.verified_email,
      user_type: data.user_type,
      institution_id: data.institution_id,
      status: data.status
    };
  }

  /**
   * Resolves a faculty member by identifier within strict institution scope.
   */
  static async findFaculty(institutionId: string, identifier: string): Promise<DirectoryUser | null> {
    if (!institutionId || !identifier) return null;
    const clean = identifier.trim().toLowerCase();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

    let query = pgDb
      .from('external_users')
      .select('id, main_auth_user_id, verified_email, user_type, institution_id, status')
      .eq('institution_id', institutionId)
      .eq('user_type', 'faculty')
      .eq('status', 'active');

    if (isUuid) {
      query = query.or(`id.eq.${clean},main_auth_user_id.eq.${clean}`);
    } else {
      query = query.ilike('verified_email', clean);
    }

    const { data: rows } = await query.limit(1);
    const data = rows?.[0];
    if (!data) return null;

    const { data: verif } = await pgDb
      .from('faculty_verifications')
      .select('status')
      .eq('faculty_id', data.id)
      .maybeSingle();

    return {
      id: data.id,
      main_auth_user_id: data.main_auth_user_id,
      verified_email: data.verified_email,
      user_type: data.user_type,
      institution_id: data.institution_id,
      status: data.status,
      faculty_verification_status: verif?.status || 'unverified'
    };
  }

  /**
   * Resolves any external user (student or faculty) within strict institution scope.
   */
  static async resolveExternalUser(institutionId: string, identifier: string): Promise<DirectoryUser | null> {
    if (!institutionId || !identifier) return null;
    const clean = identifier.trim().toLowerCase();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

    let query = pgDb
      .from('external_users')
      .select('id, main_auth_user_id, verified_email, user_type, institution_id, status')
      .eq('institution_id', institutionId)
      .eq('status', 'active');

    if (isUuid) {
      query = query.or(`id.eq.${clean},main_auth_user_id.eq.${clean}`);
    } else {
      query = query.ilike('verified_email', clean);
    }

    const { data: rows } = await query.limit(1);
    const data = rows?.[0];
    if (!data) return null;

    let verifStatus: string | null = null;
    if (data.user_type === 'faculty') {
      const { data: verif } = await pgDb
        .from('faculty_verifications')
        .select('status')
        .eq('faculty_id', data.id)
        .maybeSingle();
      verifStatus = verif?.status || 'unverified';
    }

    return {
      id: data.id,
      main_auth_user_id: data.main_auth_user_id,
      verified_email: data.verified_email,
      user_type: data.user_type,
      institution_id: data.institution_id,
      status: data.status,
      faculty_verification_status: verifStatus
    };
  }

  /**
   * Lists directory candidates eligible for cycle assignment.
   */
  static async listEligibleDirectoryCandidates(
    institutionId: string,
    cycleId: string,
    userType: 'student' | 'faculty'
  ): Promise<any[]> {
    if (!institutionId || !cycleId) return [];

    const { users } = await this.searchInstitutionUsers(institutionId, {
      userType,
      limit: 200
    });

    if (userType === 'faculty') {
      return users.filter(u => u.faculty_verification_status === 'verified');
    }

    return users;
  }
}
