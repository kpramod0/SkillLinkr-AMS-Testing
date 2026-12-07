import { NextRequest, NextResponse } from "next/server";
import { activatePanel } from "@/lib/evaluation-panel-and-schedule-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: panelId } = await params;
    const panel = await activatePanel({ panelId });
    return NextResponse.json({ success: true, panel });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
