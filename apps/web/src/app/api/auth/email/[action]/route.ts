import { resolveLocale } from "@/i18n/locale";
import { NextResponse, type NextRequest } from "next/server";
import { callEmailApi } from "@/server/email-gateway";
import { RESET_COOKIE, SIGNUP_COOKIE } from "@/server/session-cookies";

// 브라우저 액션 이름 → API 경로. 허용 목록에 없는 액션은 404다.
const ACTIONS: Record<string, { path: string; forwardCookies: string[] }> = {
  signup: { path: "/auth/email/signup", forwardCookies: [SIGNUP_COOKIE] },
  login: { path: "/auth/email/login", forwardCookies: [] },
  resend: { path: "/auth/email/resend", forwardCookies: [SIGNUP_COOKIE] },
  verify: { path: "/auth/email/verify", forwardCookies: [SIGNUP_COOKIE] },
  "password-reset-request": { path: "/auth/email/password-reset/request", forwardCookies: [] },
  "password-reset-confirm": { path: "/auth/email/password-reset/confirm", forwardCookies: [RESET_COOKIE] },
};

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  const target = ACTIONS[action];
  if (!target) return NextResponse.json({ error: { code: "not_found", message: "not found" } }, { status: 404 });
  const body = await request.json().catch(() => undefined);
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const sendsEmail = ["signup", "resend", "password-reset-request"].includes(action);
    const completesSignup = action === "verify" && body.purpose === "signup";
    if (sendsEmail || completesSignup) {
      body.locale = resolveLocale(request.cookies.get("locale")?.value, request.headers.get("accept-language"));
    } else {
      delete body.locale;
    }
  }
  return callEmailApi(request, target.path, { body, forwardCookies: target.forwardCookies });
}
