import { NextRequest, NextResponse } from "next/server";
import { requestEvaluatorOtp } from "@/lib/evaluation-governance-service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = body.email;

    if (!email || typeof email !== "string") {
      return NextResponse.json({
        success: true,
        message: "If this email has evaluator access, a verification code has been sent."
      });
    }

    const result = await requestEvaluatorOtp(email);
    return NextResponse.json(result);
  } catch (err: any) {
    // Anti-enumeration: Return generic message even on unexpected internal condition
    console.error("[requestEvaluatorOtp] Error:", err);
    return NextResponse.json({
      success: true,
      message: "If this email has evaluator access, a verification code has been sent."
    });
  }
}
