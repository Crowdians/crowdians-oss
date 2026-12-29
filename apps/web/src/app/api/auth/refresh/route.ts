import { NextResponse, type NextRequest } from "next/server";
import { loginPath, sessionPath } from "@/lib/session-path";
import { serverConfig } from "@/server/config";
import { verifyCsrf } from "@/server/csrf";
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE, applySessionCookies, markRejected } from "@/server/session-cookies";
import { accessStatus, refreshSession } from "@/server/upstream";

function unavailable() {
  return new NextResponse(null, { status: 503, headers: { "Cache-Control": "no-store" } });
}

async function renew(request: NextRequest, next?: string) {
  // 다른 요청에서 이미 교체한 쿠키가 도착했다면 다시 교체하지 않는다.
  const status = await accessStatus(request.cookies.get(ACCESS_COOKIE)?.value);
  const issueCsrf = !request.cookies.get(CSRF_COOKIE)?.value;
  if (status === 200) {
    const response = next
      ? NextResponse.redirect(new URL(next, serverConfig().appOrigin), 303)
      : new NextResponse(null, { status: 204 });
    response.headers.set("Cache-Control", "no-store");
    if (issueCsrf) applySessionCookies(response, {}, { issueCsrf });
    return response;
  }
  if (status !== 401) return unavailable();
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const result = refresh ? await refreshSession(refresh) : null;
  if (result && !result.ok && result.status !== 401) return unavailable();
  const fallback = request.nextUrl.searchParams.get("landing") === "1" ? "/" : loginPath(next ?? "/home");
  const response = next
    ? NextResponse.redirect(new URL(result?.ok ? next : fallback, serverConfig().appOrigin), 303)
    : result?.ok
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ error: { code: "unauthorized", message: "unauthorized" } }, { status: 401 });
  response.headers.set("Cache-Control", "no-store");
  if (result?.ok) applySessionCookies(response, result.cookies, { issueCsrf });
  else markRejected(request, response, result?.idle);
  return response;
}

export function GET(request: NextRequest) {
  return renew(request, sessionPath(request.nextUrl.searchParams.get("next")));
}

export function POST(request: NextRequest) {
  return verifyCsrf(request) ?? renew(request);
}
