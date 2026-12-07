import { NextRequest } from "next/server";
import { verifyKeycloakUser } from "@/lib/keycloak-pg";
import { checkAmsAccess } from "@/lib/academic-ams-service";

export interface ObeAdminAccess {
  userId: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  institutionId: string | null;
  institutionName: string | null;
  domain: string | null;
  status: string;
}

export async function getObeAdminAccess(request: NextRequest): Promise<ObeAdminAccess | null> {
  let userId: string | null = null;

  try {
    const kc = await verifyKeycloakUser(request, "skilllinkr-ams");
    if (kc.ok) {
      userId = kc.user.id;
    }
  } catch {}

  if (!userId) {
    const sessionCookie = request.cookies.get("ams_admin_session");
    if (sessionCookie?.value) {
      try {
        let rawVal = sessionCookie.value;
        try { rawVal = decodeURIComponent(rawVal); } catch {}
        const adminSession = JSON.parse(rawVal);
        if (adminSession?.user_id) {
          userId = adminSession.user_id;
        } else if (adminSession?.id) {
          userId = adminSession.id;
        }
      } catch {}
    }
  }

  if (!userId) return null;

  const access = await checkAmsAccess(userId);
  if (!access.isAdmin && !access.isSuperAdmin) return null;

  return { ...access, userId };
}
