import { NextRequest, NextResponse } from "next/server";
import { compareHistoricalAttainmentRuns } from "@/lib/obe-attainment-and-analytics-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { runIds } = body;
  if (!runIds || !Array.isArray(runIds)) {
    return NextResponse.json({ error: "INVALID_PARAM", message: "runIds array required" }, { status: 400 });
  }

  try {
    const comparison = await compareHistoricalAttainmentRuns(runIds);
    return NextResponse.json({ success: true, ...comparison });
  } catch (err: any) {
    return NextResponse.json({ error: "OPERATION_FAILED", message: err.message }, { status: 400 });
  }
}
