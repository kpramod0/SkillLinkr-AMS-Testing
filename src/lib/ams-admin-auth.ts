import { pgDb } from '@/lib/pg-db';
import { checkAmsAccess } from "@/lib/academic-ams-service";
import { verifyAmsSessionCookie } from "@/lib/auth/session-cookie";

const IS_DEV_OR_TEST = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";

export interface AmsAdminSession {
  user: {
    id: string;
    email: string;
  };
  access: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    isSuperAcademicAdmin?: boolean;
    isInstitutionAdmin?: boolean;
    isBranchAdmin?: boolean;
    branchScopeProgramId?: string | null;
    userVisibilityMode?: string | null;
    domain: string | null;
    institutionId: string | null;
    institutionName: string | null;
  };
  institutionId: string;
  validDomains: string[];
}

export async function resolveAmsAdminSession(request: Request): Promise<AmsAdminSession | null> {
  let userEmail: string | null = null;
  let userId: string | null = null;
  let sessionInstId: string | null = null;

  // 0. Check x-user-email or x-authenticated-user-email header ONLY in dev/test
  if (IS_DEV_OR_TEST) {
    const headerEmail = request.headers.get("x-user-email") || request.headers.get("x-authenticated-user-email");
    if (headerEmail) {
      userEmail = headerEmail.toLowerCase().trim();
    }
  }

  // 1. Try reading & verifying ams_admin_session or ams_academic_session cookie
  let rawCookieVal: string | null = null;
  if ('cookies' in request && typeof (request as any).cookies?.get === 'function') {
    rawCookieVal = (request as any).cookies.get("ams_admin_session")?.value || (request as any).cookies.get("ams_academic_session")?.value;
  }

  if (!rawCookieVal) {
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader.match(/(?:ams_admin_session|ams_academic_session)=([^;]+)/);
    if (match) rawCookieVal = match[1];
  }

  const session = verifyAmsSessionCookie(rawCookieVal);
  if (session) {
    if (session.email) userEmail = String(session.email).toLowerCase().trim();
    if (session.main_auth_user_id || session.user_id || session.id) {
      userId = session.main_auth_user_id || session.user_id || session.id;
    }
    if (session.institution_id) sessionInstId = session.institution_id;
  }

  // 2. Try Keycloak session cookie (p473_kc_token) if cookie wasn't sufficient
  if (!userEmail) {
    try {
      const { cookies } = await import('next/headers');
      const { verifyKeycloakTokenString } = await import('@/lib/keycloak-pg');
      const cookieStore = await cookies();
      const kcTok = cookieStore.get('p473_kc_token')?.value;
      if (kcTok) {
        const kc = await verifyKeycloakTokenString(kcTok, 'skilllinkr-ams');
        if (kc.ok) {
          userEmail = kc.user.email.toLowerCase().trim();
          userId = kc.user.id;
        }
      }
    } catch {}
  }

  // 3. Dev / test-only fallback for admin@kiit.ac.in
  if (!userEmail && IS_DEV_OR_TEST) {
    userEmail = "admin@kiit.ac.in";
    userId = "00000000-0000-0000-0000-000000000003";
    sessionInstId = "univ-kiit-001";
  }

  if (!userEmail) {
    return null;
  }

  const access = await checkAmsAccess(userEmail || userId || "");
  const targetInstitutionId = sessionInstId || access.institutionId || "univ-kiit-001";

  // Resolve valid domains for this institution with fast 50ms circuit breaker
  let validDomains: string[] = [];
  try {
    const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 50));
    const res = await Promise.race([
      pgDb
        .from('institution_domains')
        .select('domain')
        .eq('institution_id', targetInstitutionId),
      timeoutPromise
    ]);

    const domains = res?.data;
    if (domains && domains.length > 0) {
      validDomains = domains.map((d: any) => d.domain.toLowerCase().trim()).filter(Boolean);
    }
  } catch {}

  // Fallback default domains if empty or DB offline
  if (validDomains.length === 0) {
    if (targetInstitutionId === 'univ-kiit-001' || userEmail.endsWith('@kiit.ac.in') || (access.domain && access.domain.includes('kiit'))) {
      validDomains = ['kiit.ac.in'];
    } else if (access.domain && access.domain !== '*') {
      validDomains = [access.domain.toLowerCase().trim()];
    } else {
      validDomains = ['kiit.ac.in'];
    }
  }

  return {
    user: {
      id: userId || userEmail,
      email: userEmail
    },
    access: {
      ...access,
      domain: access.domain || validDomains[0] || 'kiit.ac.in',
      institutionId: targetInstitutionId,
      institutionName: access.institutionName || 'Kalinga Institute of Industrial Technology'
    },
    institutionId: targetInstitutionId,
    validDomains
  };
}

