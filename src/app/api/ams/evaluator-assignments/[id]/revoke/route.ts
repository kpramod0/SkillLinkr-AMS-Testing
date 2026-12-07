import { NextRequest, NextResponse } from "next/server";
import { requireTenantContext } from "@/lib/tenants/tenant-context";
import { revokeAssignment } from "@/lib/evaluation-governance-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  contextParam: { params: Promise<{ id: string }> }
) {
  const { id } = await contextParam.params;
  try {
    const { context, errorResponse } = await requireTenantContext(request, { requireMutation: true });
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    const institutionId = context.institutionId;

    if (!institutionId) {
      return NextResponse.json({ error: "Institution scope required" }, { status: 400 });
    }

    const assignment = await revokeAssignment({
      assignmentId: id,
      institutionId,
      reason: body.reason,
      actorId: context.actor.currentAuthUserId
    });

    return NextResponse.json({ assignment });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to revoke assignment" }, { status: 400 });
  }
}
