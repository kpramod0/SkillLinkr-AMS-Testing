import { NextRequest, NextResponse } from "next/server";
import { setPanelChair } from "@/lib/evaluation-panel-and-schedule-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: panelId } = await params;
    const body = await request.json();
    const member = await setPanelChair({
      panelId,
      panelMemberId: body.panelMemberId
    });
    return NextResponse.json({ success: true, member });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
