import { NextRequest, NextResponse } from "next/server";
import { requireTenantContext } from "@/lib/tenants/tenant-context";
import { getSubmittedAssessment } from "@/lib/evaluation-governance-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { context, errorResponse } = await requireTenantContext(request);
    if (errorResponse) return errorResponse;

    const { id } = await params;
    const result = await getSubmittedAssessment({
      assignmentId: id,
      actorContext: {
        isAdmin: true,
        institutionId: context.actor.isSuperAdmin ? undefined : (context.institutionId || undefined)
      }
    });

    return NextResponse.json(result);
  } catch (err: any) {
    const isForbidden = err.message?.includes("FORBIDDEN_INSTITUTION");
    const isNotFound = err.message?.includes("SUBMISSION_NOT_FOUND") || err.message?.includes("ASSIGNMENT_NOT_FOUND");
    const status = isForbidden ? 403 : isNotFound ? 404 : 400;
    return NextResponse.json({ error: err.message || "Failed to load submitted assessment" }, { status });
  }
}
