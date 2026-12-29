import { sessionPath } from "@/lib/session-path";
import { NextResponse } from "next/server";
import { serverConfig } from "@/server/config";
import { OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, authorizationUrl, isConfigured, isOAuthProvider, newPkce, newState } from "@/server/oauth";

// OAuth 시작: state와 PKCE verifier를 짧은 수명의 HttpOnly 쿠키에 두고 제공자로 이동한다.
export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const { authUrl, secureCookies } = serverConfig();
  const fail = () => NextResponse.redirect(new URL("/login?error=oauth_failed", authUrl), 302);
  if (!isOAuthProvider(provider) || !isConfigured(provider)) return fail();

  const state = newState();
  const { verifier, challenge } = newPkce();
  const redirectUri = new URL(`/api/auth/callback/${provider}`, authUrl).toString();
  const response = NextResponse.redirect(authorizationUrl(provider, { state, challenge, redirectUri }), 302);
  const opts = { httpOnly: true, secure: secureCookies, sameSite: "lax" as const, path: "/api/auth", maxAge: 600 };
  response.cookies.set({ name: OAUTH_STATE_COOKIE, value: state, ...opts });
  response.cookies.set({ name: OAUTH_VERIFIER_COOKIE, value: verifier, ...opts });
  response.cookies.set({ name: "oauthNext", value: sessionPath(new URL(request.url).searchParams.get("next")), ...opts });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
