import "server-only";
import type { Method } from "axios";
import { NextResponse, type NextRequest } from "next/server";
import { verifyCsrf } from "./csrf";
import { ACCESS_COOKIE, REFRESH_COOKIE, applySessionCookies, markRejected, parseUpstreamCookies, type SessionCookies } from "./session-cookies";
import { refreshSession, upstream } from "./upstream";

const NO_STORE = { "Cache-Control": "no-store" };

function unauthorized(request: NextRequest, idle = false) {
  const response = NextResponse.json({ error: { code: "unauthorized", message: "unauthorized" } }, { status: 401, headers: NO_STORE });
  // Only auth routes can see the refresh cookie. An ordinary 401 can still recover.
  if (request.nextUrl.pathname.startsWith("/api/auth/")) markRejected(request, response, idle);
  return response;
}

function refreshFailure(request: NextRequest, status: number, idle?: boolean) {
  return status === 401 ? unauthorized(request, idle) : new NextResponse(null, { status: 503, headers: NO_STORE });
}

// 브라우저 요청을 API로 전달한다. access가 없거나 401이면 refresh로 한 번만 갱신해 재시도한다.
// skipCsrf는 브라우저가 직접 보내지 않는 호출(OAuth 콜백: state·PKCE로 검증)에만 쓴다.
export async function callApi(request: NextRequest, method: Method, path: string, body?: unknown, options: { headers?: Record<string, string>; skipCsrf?: boolean } = {}): Promise<NextResponse> {
  if (method !== "GET" && !options.skipCsrf) {
    const rejected = verifyCsrf(request);
    if (rejected) return rejected;
  }
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  let renewed: SessionCookies | undefined;

  if (!accessToken) {
    if (!refresh) return unauthorized(request);
    const result = await refreshSession(refresh);
    if (!result.ok) return refreshFailure(request, result.status, result.idle);
    renewed = result.cookies;
    accessToken = result.cookies.access?.value;
  }
  if (!accessToken) return unauthorized(request);

  const ifMatch = request.headers.get("if-match") ?? undefined;
  let res = await upstream(method, path, { body, cookies: { accessToken }, ifMatch, headers: options.headers });
  if (res.status === 401 && refresh && !renewed) {
    const result = await refreshSession(refresh);
    if (!result.ok) return refreshFailure(request, result.status, result.idle);
    renewed = result.cookies;
    res = await upstream(method, path, { body, cookies: { accessToken: result.cookies.access?.value ?? "" }, ifMatch, headers: options.headers });
  }

  // 일반 API 경로에는 refresh 쿠키가 오지 않는다. 최초 401에서는 브라우저의 갱신 기회를 보존한다.
  if (res.status === 401) return unauthorized(request);

  const proof = method === "POST" && (path === "/auth/email/reauthenticate" || path === "/auth/reauth/complete");
  if (proof && res.status === 204) {
    // A transparent refresh may have preceded proof. Those credentials are already retired.
    const replacement = parseUpstreamCookies(res.setCookie);
    if (!replacement.access || !replacement.refresh) {
      return NextResponse.json({ error: { code: "reauthentication_failed" } }, { status: 502, headers: NO_STORE });
    }
    const response = new NextResponse(null, { status: 204, headers: NO_STORE });
    applySessionCookies(response, replacement, { issueCsrf: true });
    return response;
  }

  if (res.status === 200 && method === "GET" && path.split("?")[0] === "/users/me/profile/image" && Buffer.isBuffer(res.data)) {
    const image = new NextResponse(new Uint8Array(res.data), { headers: { ...NO_STORE, "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" } });
    if (renewed) applySessionCookies(image, renewed);
    return image;
  }
  const response = res.status === 204 ? new NextResponse(null, { status: 204, headers: NO_STORE }) : NextResponse.json(res.data ?? {}, { status: res.status, headers: NO_STORE });
  if (res.retryAfter) response.headers.set("Retry-After", res.retryAfter);
  if (res.etag) response.headers.set("ETag", res.etag);
  if (renewed) applySessionCookies(response, renewed);
  return response;
}
