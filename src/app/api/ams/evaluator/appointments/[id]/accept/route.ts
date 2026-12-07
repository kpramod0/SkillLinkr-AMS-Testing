import { NextRequest, NextResponse } from "next/server";
import { acceptAppointment } from "@/lib/evaluation-panel-and-schedule-service";
import { getEvaluatorSessionFromRequest } from "@/lib/evaluation-governance-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getEvaluatorSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "FORBIDDEN: Evaluator session required" }, { status: 403 });
    }
    const { id: assignmentId } = await params;
    const result = await acceptAppointment({
      assignmentId,
      evaluatorId: session.evaluatorId
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
