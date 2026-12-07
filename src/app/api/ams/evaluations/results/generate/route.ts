import { NextRequest, NextResponse } from "next/server";
import { generateProvisionalResult } from "@/lib/evaluation-result-composition-service";
import { requireTenantContext, validateProjectTenantScope } from "@/lib/tenants/tenant-context";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    const { projectId, institution_id } = body;

    // Zero Client Trust
    if (institution_id && institution_id !== context.institutionId && !context.actor.isSuperAdmin) {
      return NextResponse.json({ 
        error: "CROSS_TENANT_ACCESS_DENIED: Supplied institution_id does not match tenant" 
      }, { status: 403 });
    }

    if (!projectId) {
      return NextResponse.json({ error: "BAD_REQUEST", message: "projectId is required." }, { status: 400 });
    }

    // Phase 4 Object-Level Tenant Scope Validation (P4-17, P4-21)
    await validateProjectTenantScope(projectId, context);

    const outcome = await generateProvisionalResult({
      projectId,
      actorId: context.actor.currentAuthUserId,
      actorContext: {
        isAdmin: true,
        isSuperAdmin: context.actor.isSuperAdmin || false,
        institutionId: context.institutionId
      }
    });

    return NextResponse.json(outcome);
  } catch (err: any) {
    const status = err.status || (err.message?.includes("FORBIDDEN") || err.message?.includes("CROSS_TENANT") ? 403 : err.message?.includes("NOT_FOUND") ? 404 : 400);
    return NextResponse.json({ error: err.message || "INTERNAL_ERROR" }, { status });
  }
}
