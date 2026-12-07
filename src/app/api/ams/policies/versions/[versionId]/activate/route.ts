import { NextRequest, NextResponse } from "next/server";
import { resolveAmsAdminSession } from "@/lib/ams-admin-auth";
import { activatePolicyVersion } from "@/lib/evaluation-governance-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ versionId: string }> }
) {
  const { versionId } = await context.params;
  try {
    const session = await resolveAmsAdminSession(request);
    if (!session || (!session.access.isAdmin && !session.access.isSuperAdmin)) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const institutionId = session.access.isSuperAdmin 
      ? (body.institutionId || session.institutionId) 
      : (session.institutionId || body.institutionId);

    if (!institutionId) {
      return NextResponse.json({ error: "Institution scope required" }, { status: 400 });
    }

    const updated = await activatePolicyVersion({
      versionId,
      institutionId,
      actorId: session.user.id
    });

    return NextResponse.json({ version: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to activate policy version" }, { status: 400 });
  }
}
