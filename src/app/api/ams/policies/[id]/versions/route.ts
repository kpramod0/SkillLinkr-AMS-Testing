import { NextRequest, NextResponse } from "next/server";
import { resolveAmsAdminSession } from "@/lib/ams-admin-auth";
import { createPolicyVersion } from "@/lib/evaluation-governance-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await resolveAmsAdminSession(request);
    if (!session || (!session.access.isAdmin && !session.access.isSuperAdmin)) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const body = await request.json();
    const institutionId = session.access.isSuperAdmin 
      ? (body.institutionId || session.institutionId) 
      : (session.institutionId || body.institutionId);

    if (!institutionId) {
      return NextResponse.json({ error: "Institution scope required" }, { status: 400 });
    }

    const result = await createPolicyVersion({
      policyId: id,
      institutionId,
      maximumMarks: body.maximumMarks,
      componentRoundingMode: body.componentRoundingMode,
      finalRoundingMode: body.finalRoundingMode,
      displayDecimalPlaces: body.displayDecimalPlaces,
      components: body.components,
      actorId: session.user.id
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to create policy version" }, { status: 400 });
  }
}
