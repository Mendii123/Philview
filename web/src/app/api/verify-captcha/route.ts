import { NextResponse } from "next/server";
import { verifyTurnstileToken } from "@/lib/captchaServer";
import { getClientIp } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { token?: string; action?: string };
    const result = await verifyTurnstileToken(body.token, body.action ?? "", getClientIp(req.headers));
    return NextResponse.json(result);
  } catch (err) {
    console.error("[verify-captcha]", err);
    return NextResponse.json({ success: false, error: ["internal-error"] }, { status: 500 });
  }
}
