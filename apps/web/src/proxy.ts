import { ACCESS_COOKIE, CSRF_COOKIE, sessionRejected } from "@/server/session-cookies";
import { resolveLocale } from "@/i18n/locale";
import { CLI_AUTHORIZE, MCP_AUTHORIZE, MCP_DEVICE, sessionPath, withApprovalReturn } from "@/lib/session-path";
import { NextResponse, type NextRequest } from "next/server";

// 브라우저가 refresh 쿠키를 보내는 인증 경로에서만 토큰을 교체한다.
export function proxy(request: NextRequest) {
  const redirectBase = process.env.AUTH_URL || request.url;
  const { pathname } = request.nextUrl;
  const localized = pathname.match(/^\/(ko|en)\/(?:docs(?:\/.*)?|terms|privacy)$/);
  if (localized?.[1]) {
    // Override only this request, leaving the user's saved preference intact.
    request.cookies.set("locale", localized[1]);
    return NextResponse.next({ request: { headers: request.headers } });
  }
  if (pathname === CLI_AUTHORIZE || pathname === MCP_DEVICE) {
    const response = request.nextUrl.searchParams.has("user_code")
      ? NextResponse.redirect(new URL(pathname, redirectBase))
      : NextResponse.next();
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  const isGuestPage = pathname === "/login" || pathname === "/signup";

  const pending = request.cookies.has("onboardingPending");
  const profile = pathname === "/onboarding/profile";
  if (pending) return profile ? NextResponse.next() : NextResponse.redirect(new URL(withApprovalReturn("/onboarding/profile", pathname === MCP_AUTHORIZE || pathname === "/review" ? pathname + request.nextUrl.search : pathname), redirectBase));
  // 화면 이동은 쿠키 유무만 확인한다. 실제 접근 권한은 각 API가 검증한다.
  const rejected = sessionRejected(request.cookies);
  const signedIn = !rejected && Boolean(request.cookies.get(ACCESS_COOKIE)?.value);
  const canRefresh = !rejected && request.cookies.has(CSRF_COOKIE);
  if (pathname === "/") {
    if (signedIn) return NextResponse.redirect(new URL("/home", redirectBase), 303);
    // refresh 쿠키는 /api/auth에서만 접근한다. 만료된 세션은 갱신 후 홈이나 랜딩으로 보낸다.
    if (canRefresh) {
      return NextResponse.redirect(new URL("/api/auth/refresh?landing=1", redirectBase), 303);
    }
    const locale = resolveLocale(request.cookies.get("locale")?.value, request.headers.get("accept-language"));
    // Let the router rewrite by path. NextURL normalizes 127.0.0.1 to localhost,
    // which makes an absolute rewrite look external to the standalone server.
    const headers = new Headers(request.headers);
    headers.set("x-landing-locale", locale);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  // Without a pending signup, only signed-in users may return to edit their profile. An expired session is renewed first.
  if (profile && !signedIn && !canRefresh) {
    return NextResponse.redirect(new URL(withApprovalReturn("/login", request.nextUrl.searchParams.get("next")), redirectBase));
  }
  if (!signedIn && !isGuestPage) {
    // refreshToken은 /api/auth 경로에서만 브라우저가 보낸다.
    const url = new URL("/api/auth/refresh", redirectBase);
    url.searchParams.set("next", sessionPath(pathname + request.nextUrl.search));
    return NextResponse.redirect(url, 303);
  }
  if (signedIn && isGuestPage) return NextResponse.redirect(new URL("/home", redirectBase), 303);
  return NextResponse.next();
}

export const config = { matcher: ["/ko/docs/:path*", "/en/docs/:path*", "/ko/terms", "/en/terms", "/ko/privacy", "/en/privacy", "/", "/mcp/authorize", "/mcp/device", "/cli/authorize", "/home/:path*", "/repositories/:path*", "/documents/:path*", "/search", "/review", "/onboarding/:path*", "/login", "/signup"] };
