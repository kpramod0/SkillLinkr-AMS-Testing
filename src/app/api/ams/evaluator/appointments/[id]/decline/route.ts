import { NextRequest, NextResponse } from "next/server";
import { declineAppointment } from "@/lib/evaluation-panel-and-schedule-service";
import { getEvaluatorSessionFromRequest } from "@/lib/evaluation-governance-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getEvaluatorSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "FORBIDDEN: Evaluator session required" }, { status: 403 });
    }
    const { id: assignmentId } = await params;
    const body = await request.json();
    const result = await declineAppointment({
      assignmentId,
      evaluatorId: session.evaluatorId,
      reason: body.reason
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
