import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { clientIp } from "./client-ip";
import { serverConfig } from "./config";
import { loginDevice } from "./login-device";
import { clearAccount, clearGithubCookies } from "@/server/clear-account";
import { applySessionCookies, beginPending, parseUpstreamCookies, previousSession, relayBindingCookies } from "./session-cookies";
import { upstream } from "./upstream";

// 이메일 인증 엔드포인트(로그인 전). CSRF 쿠키가 아직 없으므로 Origin만 검증한다.
// 가입·재설정 확인용 쿠키는 경로를 바꿔 중계하고, 로그인 쿠키가 오면(가입 확인, 이메일 로그인) 세션을 시작한다.
export async function callEmailApi(request: NextRequest, path: string, options: { body?: unknown; forwardCookies?: string[] }): Promise<NextResponse> {
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get("origin") !== serverConfig().appOrigin) {
    return NextResponse.json({ error: { code: "csrf_origin", message: "csrf origin" } }, { status: 403, headers });
  }
  const replacing = path === "/auth/email/login" ||
    (path === "/auth/email/verify" && (options.body as { purpose?: string } | undefined)?.purpose === "signup");
  const cookies: Record<string, string> = replacing ? previousSession(request) : {};
  for (const name of options.forwardCookies ?? []) {
    const value = request.cookies.get(name)?.value;
    if (value) cookies[name] = value;
  }
  const device = path === "/auth/email/login" ? loginDevice(request) : undefined;
  const res = await upstream("POST", path, { body: options.body, cookies, clientIp: clientIp(request), headers: device?.headers });
  const response = res.status === 204 ? new NextResponse(null, { status: 204, headers }) : NextResponse.json(res.data ?? {}, { status: res.status, headers });
  if (res.retryAfter) response.headers.set("Retry-After", res.retryAfter);
  relayBindingCookies(response, res.setCookie);
  if (res.status === 200 && (res.data as { onboarding_required?: boolean })?.onboarding_required) {
    clearAccount(response, false);
    if (!beginPending(response, res.setCookie)) return NextResponse.json({ error: { code: "login_failed" } }, { status: 502, headers });
    clearGithubCookies(response);
    return response;
  }
  const session = parseUpstreamCookies(res.setCookie);
  if (session.access && session.refresh) {
    clearAccount(response, false);
    applySessionCookies(response, session, { issueCsrf: true });
    device?.remember(response);
    clearGithubCookies(response);
  }
  return response;
}
