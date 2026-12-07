import { NextRequest, NextResponse } from "next/server";
import { publishEvaluationSession } from "@/lib/evaluation-panel-and-schedule-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: sessionId } = await params;
    const session = await publishEvaluationSession({ sessionId });
    return NextResponse.json({ success: true, session });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
