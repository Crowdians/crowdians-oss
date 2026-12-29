import { NextResponse, type NextRequest } from "next/server";
import { GITHUB_LINK_ENABLED } from "@/constants/features";
import { serverConfig } from "@/server/config";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/server/session-cookies";
import { GITHUB_CONNECT_SCOPE, GITHUB_COOKIE_PATH, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, authorizationUrl, isConfigured, newPkce, newState } from "@/server/oauth";

const UUID_RE = /^[0-9a-fA-F-]{36}$/;
const RETURN_COOKIE = "githubReturn";

// GitHub 연결 시작: 로그인한 사용자만. 연결을 마치면 돌아올 저장소 ID를 쿠키에 두고 GitHub로 이동한다.
export async function GET(request: NextRequest) {
  // 주소를 직접 열어도 GitHub 저장소 권한을 요청하지 않는다. 여기서 막으면 콜백과 목록 조회에 필요한 쿠키도 생기지 않는다.
  if (!GITHUB_LINK_ENABLED) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const { authUrl, secureCookies } = serverConfig();
  const repositoryId = request.nextUrl.searchParams.get("repository_id") ?? "";
  if (!UUID_RE.test(repositoryId)) return NextResponse.redirect(new URL("/repositories", authUrl), 302);
  const back = (error: string) => NextResponse.redirect(new URL(`/repositories/${repositoryId}/connect/github?error=${error}`, authUrl), 302);
  if (!request.cookies.get(ACCESS_COOKIE) && !request.cookies.get(REFRESH_COOKIE)) return NextResponse.redirect(new URL("/login", authUrl), 302);
  if (!isConfigured("github")) return back("not_configured");

  const state = newState();
  const { verifier, challenge } = newPkce();
  const redirectUri = new URL("/api/connections/github/callback", authUrl).toString();
  const response = NextResponse.redirect(authorizationUrl("github", { state, challenge, redirectUri, scope: GITHUB_CONNECT_SCOPE }), 302);
  const opts = { httpOnly: true, secure: secureCookies, sameSite: "lax" as const, path: GITHUB_COOKIE_PATH, maxAge: 600 };
  response.cookies.set({ name: OAUTH_STATE_COOKIE, value: state, ...opts });
  response.cookies.set({ name: OAUTH_VERIFIER_COOKIE, value: verifier, ...opts });
  response.cookies.set({ name: RETURN_COOKIE, value: repositoryId, ...opts });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
