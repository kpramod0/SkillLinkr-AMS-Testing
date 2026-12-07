import { NextRequest, NextResponse } from "next/server";
import { rescheduleSlot } from "@/lib/evaluation-panel-and-schedule-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: slotId } = await params;
    const body = await request.json();
    const updated = await rescheduleSlot({
      slotId,
      newStartAt: body.newStartAt,
      newEndAt: body.newEndAt,
      reason: body.reason || "Administrative reschedule",
      actorId: body.actorId || "00000000-0000-0000-0000-000000000000"
    });
    return NextResponse.json({ success: true, slot: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
