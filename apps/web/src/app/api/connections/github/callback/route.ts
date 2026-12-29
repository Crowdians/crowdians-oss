import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { GITHUB_LINK_ENABLED } from "@/constants/features";
import { callApi } from "@/server/api-gateway";
import { serverConfig } from "@/server/config";
import { GITHUB_COOKIE_PATH, GITHUB_TOKEN_COOKIE, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, exchangeGithubToken } from "@/server/oauth";

const UUID_RE = /^[0-9a-fA-F-]{36}$/;
const GITHUB_TOKEN_MAX_AGE = 60 * 60;

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// GitHub 연결 콜백: state 검증 → 코드 교환 → API에 계정 연결(PUT /connections/github) → 토큰은 HttpOnly 쿠키로만 보관.
export async function GET(request: NextRequest) {
  if (!GITHUB_LINK_ENABLED) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const { authUrl, secureCookies } = serverConfig();
  const returnId = request.cookies.get("githubReturn")?.value ?? "";
  const target = (query: string) => (UUID_RE.test(returnId) ? `/repositories/${returnId}/connect/github?${query}` : "/repositories");
  const to = (query: string) => {
    const response = NextResponse.redirect(new URL(target(query), authUrl), 302);
    for (const name of [OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, "githubReturn"]) response.cookies.delete({ name, path: GITHUB_COOKIE_PATH });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return to(params.get("error") === "access_denied" ? "error=cancelled" : "error=failed");
  const code = params.get("code"), state = params.get("state");
  const savedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value, verifier = request.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;
  if (!code || !state || !savedState || !verifier || !same(state, savedState)) return to("error=failed");

  let token: string;
  try {
    token = await exchangeGithubToken({ code, verifier, redirectUri: new URL("/api/connections/github/callback", authUrl).toString() });
  } catch {
    return to("error=failed");
  }
  // state·PKCE로 요청의 진위를 확인했으므로 CSRF 헤더 검사는 건너뛴다.
  const linked = await callApi(request, "PUT", "/connections/github", undefined, { headers: { "X-GitHub-Token": token }, skipCsrf: true });
  if (linked.status === 401) {
    // 일회용 OAuth 코드는 재사용할 수 없으므로 세션 복구 후 연결 화면으로 돌아간다.
    const refresh = new URL("/api/auth/refresh", authUrl);
    refresh.searchParams.set("next", target("error=failed"));
    const response = to("error=failed");
    response.headers.set("Location", refresh.href);
    return response;
  }
  if (linked.status !== 200) return to("error=failed");

  const response = to("connected=1");
  response.cookies.set({ name: GITHUB_TOKEN_COOKIE, value: token, httpOnly: true, secure: secureCookies, sameSite: "lax", path: GITHUB_COOKIE_PATH, maxAge: GITHUB_TOKEN_MAX_AGE });
  return response;
}
