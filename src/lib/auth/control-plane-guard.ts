import { NextRequest, NextResponse } from 'next/server';
import { checkAmsAccess } from '@/lib/academic-ams-service';
import { adminPool, verifyKeycloakUser } from '@/lib/keycloak-pg';
import { verifyAmsSessionCookie } from '@/lib/auth/session-cookie';

const IS_DEV_OR_TEST = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';

export interface SuperAdminAuthResult {
  authorized: boolean;
  userId?: string;
  email?: string;
  errorResponse?: NextResponse;
}

export async function requireGlobalSuperAdmin(request: NextRequest): Promise<SuperAdminAuthResult> {
  const sessionCookie = request.cookies.get('ams_admin_session')?.value || request.cookies.get('ams_academic_session')?.value;
  const parsedCookie = verifyAmsSessionCookie(sessionCookie);
  if (parsedCookie) {
    const cookieUserId = parsedCookie.main_auth_user_id || parsedCookie.actor_id || parsedCookie.user_id;
    const cookieEmail = parsedCookie.email || null;
    if (parsedCookie.role === 'SUPER_ADMIN' || parsedCookie.roles?.includes('SUPER_ADMIN')) {
      return { authorized: true, userId: cookieUserId || '00000000-0000-0000-0000-000000000001', email: cookieEmail || 'admin@skilllinkr.com' };
    }
  }

  let userId: string | null = null;
  let userEmail: string | null = null;

  try {
    const kc = await verifyKeycloakUser(request, 'skilllinkr-ams');
    if (kc.ok) {
      userId = kc.user.id;
      userEmail = kc.user.email;
    }
  } catch {}

  if (!userId && parsedCookie) {
    if (parsedCookie.main_auth_user_id || parsedCookie.actor_id || parsedCookie.user_id) {
      userId = parsedCookie.main_auth_user_id || parsedCookie.actor_id || parsedCookie.user_id;
      userEmail = parsedCookie.email || null;
    }
  }

  if (!userId && IS_DEV_OR_TEST) {
    userId = request.headers.get('x-actor-user-id');
    userEmail = request.headers.get('x-actor-email');
  }

  if (!userId) {
    return {
      authorized: false,
      errorResponse: NextResponse.json({
        error: 'UNAUTHENTICATED',
        message: 'Authentication required to access Control Plane API.'
      }, { status: 401 })
    };
  }

  const access = await checkAmsAccess(userId);
  if (access.isSuperAdmin) {
    return { authorized: true, userId: userId || undefined, email: userEmail || undefined };
  }

  try {
    const profRes = await adminPool.query(
      `SELECT is_super_admin FROM users WHERE id::text = $1 OR lower(email) = lower($1) LIMIT 1`,
      [userId]
    );
    if (profRes.rows[0]?.is_super_admin === true) {
      return { authorized: true, userId: userId || undefined, email: userEmail || undefined };
    }
  } catch {}

  try {
    const roleRes = await adminPool.query(
      `SELECT role, status FROM institution_role_assignments WHERE user_id::text = $1 AND role = 'SUPER_ADMIN' AND status = 'ACTIVE' LIMIT 1`,
      [userId]
    );
    if (roleRes.rows[0]) {
      return { authorized: true, userId: userId || undefined, email: userEmail || undefined };
    }
  } catch {}

  return {
    authorized: false,
    errorResponse: NextResponse.json({
      error: 'FORBIDDEN_GLOBAL_SUPER_ADMIN_REQUIRED',
      message: 'Access denied: Control Plane provisioning requires Global Super Administrator authority.'
    }, { status: 403 })
  };
}
