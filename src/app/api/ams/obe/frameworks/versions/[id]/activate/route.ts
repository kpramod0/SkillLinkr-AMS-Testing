import { NextRequest, NextResponse } from "next/server";
import { getObeAdminAccess } from "@/lib/obe-auth";
import { activateObeFrameworkVersion } from "@/lib/obe-attainment-and-analytics-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await getObeAdminAccess(request);
  if (!access) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const { id } = await params;

  try {
    const version = await activateObeFrameworkVersion(id, {
      isAdmin: access.isAdmin,
      isSuperAdmin: access.isSuperAdmin,
      institutionId: access.institutionId || undefined,
      userId: access.userId
    });
    return NextResponse.json({ success: true, version });
  } catch (err: any) {
    return NextResponse.json({ error: "OPERATION_FAILED", message: err.message }, { status: 400 });
  }
}
