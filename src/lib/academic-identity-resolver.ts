import { supabaseAdmin } from "@/lib/supabase-admin";
import { getAmsServiceToken } from "@/lib/ams-jwt";
import { localDevStore } from "@/lib/repositories/local-dev-store";
import { SharedDevStore } from "@/lib/repositories/dev-accounts-store";

export type AcademicUserResolutionResult = {
  success: boolean;
  error?: string;
  errorCode?: string;
  user?: {
    id: string; // external_users.id (UUID)
    main_auth_user_id: string;
    email: string;
    userType: string;
    institutionId: string;
    verificationStatus?: string;
  };
};

export async function resolveAcademicUserForCycleAssignment(params: {
  email: string;
  institutionId: string | null;
  expectedUserType: "student" | "faculty";
  isSuperAdmin: boolean;
}): Promise<AcademicUserResolutionResult> {
  const { email, institutionId, expectedUserType, isSuperAdmin } = params;
  const cleanEmail = email.toLowerCase().trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanEmail);

  // The AMS directory is authoritative whenever it is reachable. Local stores
  // are only an offline fallback and must never override a canonical role.
  let extUser: any = null;
  try {
    let extQuery = supabaseAdmin
      .from("external_users")
      .select("id, main_auth_user_id, verified_email, user_type, institution_id, status");
    extQuery = isUuid
      ? extQuery.or(`id.eq.${cleanEmail},main_auth_user_id.eq.${cleanEmail}`)
      : extQuery.eq("verified_email", cleanEmail);
    const timeoutPromise = new Promise<any>((_, reject) => setTimeout(() => reject(new Error("TIMEOUT")), 250));
    const { data } = await Promise.race([extQuery.maybeSingle(), timeoutPromise]);
    extUser = data;
  } catch {}

  // Offline fallback: check SharedDevStore & localDevStore only when the
  // canonical AMS directory was unavailable or had no matching identity.
  const sharedUser = SharedDevStore.getAccount(cleanEmail);
  const sharedProfile = SharedDevStore.getProfile(cleanEmail);
  const localUsers = localDevStore.getUsers(institutionId || "univ-kiit-001");
  const localUser = localUsers.find((u: any) => (u.verified_email || u.email || "").toLowerCase().trim() === cleanEmail);

  if (!extUser && (sharedUser || sharedProfile || localUser)) {
    const rawRole = sharedProfile?.personal?.role || sharedUser?.role || localUser?.user_type || (cleanEmail.includes('faculty') || cleanEmail.startsWith('facc') ? 'faculty' : 'student');
    const userRole = rawRole.toLowerCase().trim() === 'faculty' ? 'faculty' : 'student';
    const mockId = localUser?.id || localUser?.faculty_id || `ext-user-${Buffer.from(cleanEmail).toString('hex').slice(0, 16)}`;

    // Check role match
    if (userRole !== expectedUserType) {
      return {
        success: false,
        errorCode: "USER_TYPE_MISMATCH",
        error: expectedUserType === "faculty" 
          ? "This Academic User is registered as a Student, not Faculty."
          : "This Academic User is registered as Faculty, not Student."
      };
    }

    let verificationStatus = "unverified";
    if (expectedUserType === "faculty") {
      const verifs = sharedUser?.faculty_verifications || localUser?.faculty_verifications || [];
      const hasVerified = verifs.some((v: any) => v.status === "verified");
      verificationStatus = hasVerified ? "verified" : (verifs[0]?.status || "unverified");

      if (verificationStatus !== "verified") {
        return {
          success: false,
          errorCode: "FACULTY_NOT_VERIFIED",
          error: "This Faculty must be verified before being assigned to an Academic Cycle."
        };
      }
    }

    return {
      success: true,
      user: {
        id: mockId,
        main_auth_user_id: mockId,
        email: cleanEmail,
        userType: userRole,
        institutionId: institutionId || "univ-kiit-001",
        verificationStatus
      }
    };
  }

  // If not found, fetch from MAIN database via authenticated S2S API.
  if (!extUser && !isUuid) {
    try {
      const mainUrl = process.env.MAIN_API_URL || "http://localhost:3000";
      const token = await getAmsServiceToken({
        sub: "ams-system-resolver",
        isAdmin: true,
        isSuperAdmin: isSuperAdmin,
        domain: "*" // Let Main resolve any email for SuperAdmin
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 150);

      const res = await fetch(`${mainUrl}/api/internal/academic/users/resolve-bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ emails: [cleanEmail] }),
        signal: controller.signal
      }).finally(() => clearTimeout(timeoutId));

      if (res.ok) {
        const data = await res.json();
        const result = data.results?.[0];
        if (result && result.status !== "NEW_PROVISIONABLE") {
           // We found the canonical user in Main!
           // Ensure main_auth_user_id is available
           if (result.main_auth_user_id && institutionId) {
             // Idempotent upsert with safe concurrency semantics
             const { data: upsertedUser, error: upsertErr } = await supabaseAdmin
               .from("external_users")
               .upsert({
                 source_system: "skilllinkr-main",
                 main_auth_user_id: result.main_auth_user_id,
                 main_profile_id: result.main_auth_user_id,
                 verified_email: cleanEmail,
                 user_type: result.user_type || "student",
                 institution_id: institutionId,
                 status: "active"
               }, { onConflict: "source_system,main_auth_user_id" })
               .select("id, main_auth_user_id, verified_email, user_type, institution_id, status")
               .single();

             if (upsertErr) {
               console.error("Error upserting canonical user into external_users:", upsertErr);
               throw new Error("Failed to persist resolved user"); // Fail fast, do not silently swallow
             } else if (upsertedUser) {
               extUser = upsertedUser;
             }
           }
        }
      } else {
        console.error("Main S2S API error:", await res.text());
      }
    } catch (e) {
      console.error("Error resolving canonical user via S2S API:", e);
      return {
        success: false,
        errorCode: "RESOLUTION_SYSTEM_ERROR",
        error: "System error while resolving identity."
      };
    }
  }

  // 3. User genuinely missing
  if (!extUser) {
    return {
      success: false,
      errorCode: "USER_NOT_IN_ACADEMIC_USERS",
      error: "User is not in Academic Users. Add the user there first."
    };
  }

  // Check disabled status
  if (extUser.status === "disabled" || extUser.status === "revoked") {
    return {
      success: false,
      errorCode: "USER_DISABLED",
      error: "User is disabled."
    };
  }

  // 4. Institution validation
  if (!isSuperAdmin && institutionId && extUser.institution_id !== institutionId) {
    return {
      success: false,
      errorCode: "FORBIDDEN_INSTITUTION",
      error: "This user does not belong to your institution."
    };
  }

  // 5. Role validation
  if (extUser.user_type !== expectedUserType) {
    return {
      success: false,
      errorCode: "USER_TYPE_MISMATCH",
      error: expectedUserType === "faculty" 
        ? "This Academic User is registered as a Student, not Faculty."
        : "This Academic User is registered as Faculty, not Student."
    };
  }

  // 6. Faculty Verification validation
  let verificationStatus = "unverified";
  if (expectedUserType === "faculty") {
    const { data: verif } = await supabaseAdmin
      .from("faculty_verifications")
      .select("status")
      .eq("faculty_id", extUser.id)
      .maybeSingle();
    
    verificationStatus = verif?.status || "unverified";

    if (verificationStatus !== "verified") {
      return {
        success: false,
        errorCode: "FACULTY_NOT_VERIFIED",
        error: "This Faculty must be verified before being assigned to an Academic Cycle."
      };
    }
  }

  return {
    success: true,
    user: {
      id: extUser.id,
      main_auth_user_id: extUser.main_auth_user_id,
      email: extUser.verified_email,
      userType: extUser.user_type,
      institutionId: extUser.institution_id,
      verificationStatus
    }
  };
}
