import { NextRequest, NextResponse } from "next/server";
import { requireTenantContext } from "@/lib/tenants/tenant-context";
import { rebindAssignmentRoster } from "@/lib/evaluation-governance-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const institutionId = context.institutionId;

    if (!institutionId || !body.assignmentId) {
      return NextResponse.json({ error: "Institution scope and assignmentId required" }, { status: 400 });
    }

    const updated = await rebindAssignmentRoster({
      assignmentId: body.assignmentId,
      institutionId,
      actorId: context.actor.currentAuthUserId
    });

    return NextResponse.json({ assignment: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to rebind assignment roster" }, { status: 400 });
  }
}
