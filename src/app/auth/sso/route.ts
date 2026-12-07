import { NextRequest, NextResponse } from "next/server";
import { getAmsServiceToken } from "@/lib/ams-jwt";
import { pgDb } from '@/lib/pg-db';
import { TenantHostResolver } from "@/lib/tenants/tenant-host-resolver";
import { signAmsSessionCookie } from "@/lib/auth/session-cookie";

function renderFriendlyErrorHtml(title: string, message: string, detail?: string) {
  const html = `<!DOCTYPE html>
<html lang="en" class="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} — SkillLinkr Academic Workspace</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --text-muted: #64748b;
      --primary: #d97706;
      --primary-hover: #b45309;
      --danger: #dc2626;
      --danger-bg: #fef2f2;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      min-height: 100vh;
      align-items: center;
      justify-content: center;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 36px;
      max-width: 440px;
      width: 90%;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
      text-align: center;
    }
    .icon {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 50%;
      background: var(--danger-bg);
      color: var(--danger);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
    }
    h1 {
      font-size: 20px;
      font-weight: 700;
      margin: 0 0 8px;
      color: var(--text);
    }
    p {
      font-size: 14px;
      line-height: 1.5;
      color: var(--text-muted);
      margin: 0 0 24px;
    }
    .btn {
      display: inline-block;
      background: var(--primary);
      color: #ffffff;
      text-decoration: none;
      padding: 10px 20px;
      border-radius: 10px;
      font-weight: 600;
      font-size: 14px;
      transition: background 0.15s;
    }
    .btn:hover {
      background: var(--primary-hover);
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">⚠️</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="http://localhost:3000/main/academic" class="btn">Return to SkillLinkr</a>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 400,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get("code");
    if (!code) {
      return renderFriendlyErrorHtml(
        "Invalid Sign-in Link",
        "The sign-in request is missing required authorization parameters. Please return to SkillLinkr and try again."
      );
    }

    // Phase 8: Authoritative Host Resolution (Section 16 & 48)
    const trustedHost = TenantHostResolver.getTrustedHost(request);
    let hostResolution: any = null;
    if (trustedHost && !TenantHostResolver.isMainSkillLinkrHost(trustedHost) && !TenantHostResolver.isReservedHost(trustedHost)) {
      hostResolution = await TenantHostResolver.resolveTenantFromHost(trustedHost);
      if (hostResolution.surface === "TENANT_NOT_FOUND") {
        return renderFriendlyErrorHtml(
          "Workspace Not Found",
          "No university academic workspace is registered for this address."
        );
      }
      if (hostResolution.surface === "TENANT_HOSTNAME_DISABLED") {
        return renderFriendlyErrorHtml(
          "Workspace Address Disabled",
          "This university workspace address is currently disabled."
        );
      }
      if (hostResolution.surface === "TENANT_SUSPENDED") {
        return renderFriendlyErrorHtml(
          "Workspace Suspended",
          "This university workspace has been temporarily suspended."
        );
      }
      if (hostResolution.surface === "TENANT_INACTIVE") {
        return renderFriendlyErrorHtml(
          "Workspace Unavailable",
          "This university workspace is currently inactive."
        );
      }
    }

    // Determine current tenant slug (authoritative host resolution takes precedence)
    const tenantSlug = hostResolution?.tenant?.slug || 
                       request.headers.get("x-tenant-slug") || 
                       request.nextUrl.searchParams.get("tenant_slug") || 
                       process.env.NEXT_PUBLIC_TENANT_SLUG || 
                       "kiit";

    const mainUrl = process.env.MAIN_APP_URL || process.env.MAIN_API_URL || process.env.MAIN_INTERNAL_URL || "http://localhost:3000";

    // Sign RS256 assertion token to authenticate S2S redemption request
    let amsToken = "";
    try {
      amsToken = await getAmsServiceToken({
        issuer: "skilllinkr-ams-local",
        audience: "skilllinkr-main-local",
        tenant_slug: tenantSlug,
      });
    } catch (e: any) {
      console.error("[SSO Landing] Failed to generate S2S service token:", e);
      return renderFriendlyErrorHtml(
        "Configuration Error",
        "The academic workspace is currently unable to complete verification. Please contact support."
      );
    }

    // Call Main's S2S redeem endpoint
    const redeemRes = await fetch(`${mainUrl}/api/internal/sso/redeem`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${amsToken}`,
      },
      body: JSON.stringify({
        code,
        tenant_slug: tenantSlug,
      }),
    });

    if (!redeemRes.ok) {
      const errData = await redeemRes.json().catch(() => ({}));
      const errCode = errData.error || "";

      if (errCode === "CODE_EXPIRED") {
        return renderFriendlyErrorHtml(
          "Link Expired",
          "Your sign-in link expired. Please return to SkillLinkr and try again."
        );
      }
      if (errCode === "REPLAY_DETECTED") {
        return renderFriendlyErrorHtml(
          "Link Already Used",
          "This sign-in link has already been used. Please return to SkillLinkr and try again."
        );
      }
      if (errCode === "TENANT_MISMATCH") {
        return renderFriendlyErrorHtml(
          "Workspace Mismatch",
          "Sign-in denied: This link belongs to a different university workspace."
        );
      }
      if (errCode === "TENANT_INACTIVE") {
        return renderFriendlyErrorHtml(
          "Workspace Unavailable",
          "Your university's academic workspace is temporarily unavailable."
        );
      }

      return renderFriendlyErrorHtml(
        "Sign-in Failed",
        errData.message || "Your university academic membership could not be verified."
      );
    }

    const redeemData = await redeemRes.json();
    const { main_auth_user_id, institution_id, tenant_id, tenant_slug: verifiedSlug, email } = redeemData;

    // Phase 8: Authoritative Host / SSO Tenant Binding (Section 16, 48: P8-21, P8-22)
    if (hostResolution?.tenant) {
      if (hostResolution.tenant.id !== tenant_id || hostResolution.tenant.slug.toLowerCase() !== verifiedSlug.toLowerCase()) {
        return renderFriendlyErrorHtml(
          "Workspace Mismatch",
          "Sign-in denied: This authorization code was issued for a different university workspace."
        );
      }
      if (hostResolution.institutionId && hostResolution.institutionId !== institution_id) {
        return renderFriendlyErrorHtml(
          "Workspace Mismatch",
          "Sign-in denied: This authorization code does not match the receiving university host."
        );
      }
    }

    // Resolve local AMS actor
    let actorType = "student";
    let primaryRole = "student";
    let roles: string[] = ["student"];
    let externalUserId: string | null = null;
    let targetRedirect = "/tenant?role=student";

    // 1. Check Super Admin
    let superProf: any = null;
    const { data: superByUuid } = await pgDb
      .from("academic_super_admin_profiles")
      .select("id")
      .eq("auth_user_id", main_auth_user_id)
      .eq("status", "active")
      .maybeSingle();

    superProf = superByUuid;

    if (!superProf && email) {
      const { data: superByEmail } = await pgDb
        .from("academic_super_admin_profiles")
        .select("id")
        .ilike("email", email)
        .eq("status", "active")
        .maybeSingle();
      superProf = superByEmail;
    }

    if (superProf) {
      actorType = "admin";
      primaryRole = "SUPER_ADMIN";
      roles = ["SUPER_ADMIN"];
      targetRedirect = "/control-plane";
    } else {
      // 2. Check Admin role assignments
      let adminAss: any = null;
      const { data: adminByUuid } = await pgDb
        .from("institution_role_assignments")
        .select("id, role, status")
        .eq("user_id", main_auth_user_id)
        .eq("institution_id", institution_id)
        .in("status", ["ACTIVE", "active"])
        .maybeSingle();

      adminAss = adminByUuid;

      if (!adminAss && email) {
        const { data: adminByEmail } = await pgDb
          .from("institution_role_assignments")
          .select("id, role, status")
          .ilike("user_id", email)
          .eq("institution_id", institution_id)
          .in("status", ["ACTIVE", "active"])
          .maybeSingle();
        adminAss = adminByEmail;
      }

      if (adminAss) {
        actorType = "admin";
        primaryRole = adminAss.role;
        roles = [adminAss.role];
        targetRedirect = "/tenant";
      } else {
        // 3. Check external_users (Student / Faculty)
        let extUser: any = null;
        const { data: extByUuid } = await pgDb
          .from("external_users")
          .select("id, user_type, status")
          .eq("main_auth_user_id", main_auth_user_id)
          .eq("institution_id", institution_id)
          .maybeSingle();

        extUser = extByUuid;

        if (!extUser && email) {
          const { data: extByEmail } = await pgDb
            .from("external_users")
            .select("id, user_type, status")
            .ilike("verified_email", email)
            .eq("institution_id", institution_id)
            .maybeSingle();
          extUser = extByEmail;
        }

        if (extUser) {
          externalUserId = extUser.id;
          actorType = extUser.user_type;
          primaryRole = extUser.user_type;
          roles = [extUser.user_type];

          if (extUser.user_type === "faculty") {
            targetRedirect = "/tenant?role=faculty";
          } else {
            targetRedirect = "/tenant?role=student";
          }
        }
      }
    }

    // Build session payload
    const sessionPayload = {
      id: main_auth_user_id,
      user_id: main_auth_user_id,
      main_auth_user_id,
      email: email || "",
      institution_id,
      tenant_id,
      tenant_slug: verifiedSlug,
      user_type: actorType,
      role: primaryRole,
      roles,
      external_user_id: externalUserId,
      created_at: new Date().toISOString(),
    };

    const sessionCookieValue = signAmsSessionCookie(sessionPayload);

    // Create redirect response with secure HttpOnly cookies, validating trusted redirect host
    const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const trimmedHost = rawHost.trim().toLowerCase();
    const isValidHostSyntax = Boolean(trimmedHost) && !/[\s,@/\\]/.test(trimmedHost);
    let isTrustedHost = false;
    if (isValidHostSyntax) {
      const hostOnly = trimmedHost.split(":")[0];
      const portPart = trimmedHost.includes(":") ? trimmedHost.split(":")[1] : "";
      const portOk = !portPart || /^\d{1,5}$/.test(portPart);
      if (portOk) {
        let configuredSiteHost = "";
        try {
          if (process.env.NEXT_PUBLIC_SITE_URL) configuredSiteHost = new URL(process.env.NEXT_PUBLIC_SITE_URL).host.toLowerCase();
        } catch {}
        const isLocalHost = (hostOnly === "localhost" || hostOnly === "127.0.0.1") && (!portPart || portPart === "3002" || (configuredSiteHost && trimmedHost === configuredSiteHost));
        const isSkillLinkrHost =
          hostOnly === "skilllinkr.com" ||
          hostOnly === "www.skilllinkr.com" ||
          hostOnly === "ams.skilllinkr.com" ||
          /^[a-z0-9-]+\.skilllinkr\.com$/.test(hostOnly) ||
          /^[a-z0-9-]+\.skilllinkr\.localhost$/.test(hostOnly);
        const isConfiguredHost = Boolean(configuredSiteHost && trimmedHost === configuredSiteHost);
        const isResolvedTenantHost = Boolean(hostResolution?.tenant && hostResolution.hostname && hostOnly === String(hostResolution.hostname).toLowerCase());
        isTrustedHost = isLocalHost || isSkillLinkrHost || isConfiguredHost || isResolvedTenantHost;
      }
    }
    if (trimmedHost && !isTrustedHost) {
      return renderFriendlyErrorHtml(
        "Untrusted Host",
        "Sign-in denied: The requested academic workspace host is not trusted."
      );
    }
    const reqProto = request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://") ? "https" : "http";
    const redirectBase = isTrustedHost ? `${reqProto}://${trimmedHost}` : request.url;
    const response = NextResponse.redirect(new URL(targetRedirect, redirectBase));

    // Host-scoped tenant session cookie
    response.cookies.set("ams_academic_session", sessionCookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    // Also set ams_admin_session for legacy admin routes compatibility if admin
    if (actorType === "admin") {
      response.cookies.set("ams_admin_session", sessionCookieValue, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60,
      });
    }

    return response;
  } catch (err: any) {
    console.error("[SSO Landing Exception]", err);
    return renderFriendlyErrorHtml(
      "Sign-in Error",
      "An unexpected error occurred during academic sign-in. Please return to SkillLinkr and try again."
    );
  }
}
