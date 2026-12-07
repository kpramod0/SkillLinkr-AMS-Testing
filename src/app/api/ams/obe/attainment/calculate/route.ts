import { NextRequest, NextResponse } from "next/server";
import { getObeAdminAccess } from "@/lib/obe-auth";
import { calculateAttainmentRun } from "@/lib/obe-attainment-and-analytics-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const access = await getObeAdminAccess(request);
  if (!access) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const body = await request.json();
  const institutionId = body.institutionId || access.institutionId;

  try {
    const run = await calculateAttainmentRun({
      institutionId: institutionId!,
      programId: body.programId,
      cycleId: body.cycleId,
      frameworkVersionId: body.frameworkVersionId,
      attainmentConfigId: body.attainmentConfigId,
      actorContext: { isAdmin: access.isAdmin, isSuperAdmin: access.isSuperAdmin, institutionId: access.institutionId || undefined, userId: access.userId }
    });
    return NextResponse.json({ success: true, run });
  } catch (err: any) {
    return NextResponse.json({ error: "OPERATION_FAILED", message: err.message }, { status: 400 });
  }
}
