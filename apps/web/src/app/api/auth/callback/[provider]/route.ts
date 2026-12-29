import { sessionPath, withApprovalReturn } from "@/lib/session-path";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { serverConfig } from "@/server/config";
import { callApi } from "@/server/api-gateway";
import { clientIp } from "@/server/client-ip";
import { loginDevice } from "@/server/login-device";
import { API_PROVIDER, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, exchangeIdentity, isOAuthProvider } from "@/server/oauth";
import { clearAccount, clearGithubCookies } from "@/server/clear-account";
import { applySessionCookies, beginPending, parseUpstreamCookies, previousSession } from "@/server/session-cookies";
import { upstream } from "@/server/upstream";

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// OAuth 콜백: state 검증 → 코드 교환 → API /auth/login → 세션 쿠키 발급 → 첫 화면 결정.
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const { authUrl } = serverConfig();
  const to = (path: string) => {
    const response = NextResponse.redirect(new URL(path, authUrl), 302);
    response.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/api/auth" });
    response.cookies.delete({ name: OAUTH_VERIFIER_COOKIE, path: "/api/auth" });
    response.cookies.delete({ name: "oauthNext", path: "/api/auth" });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
  if (!isOAuthProvider(provider)) return to("/login?error=oauth_failed");

  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const savedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;
  const reauth = savedState?.startsWith("reauth.");
  const resume = (success: boolean) => {
    const url = new URL(sessionPath(request.cookies.get("oauthNext")?.value), authUrl);
    url.searchParams.set("reauth", success ? "complete" : "failed");
    return to(url.pathname + url.search + url.hash);
  };
  const failed = () => reauth ? resume(false) : to("/login?error=oauth_failed");
  if (params.get("error")) return reauth ? resume(false) : to(params.get("error") === "access_denied" ? "/login?error=oauth_cancelled" : "/login?error=oauth_failed");
  if (!code || !state || !savedState || !verifier || !same(state, savedState)) return failed();
  if (reauth && !state.startsWith(`reauth.${API_PROVIDER[provider]}.`)) return failed();

  let identity;
  try {
    identity = await exchangeIdentity(provider, { code, verifier, redirectUri: new URL(`/api/auth/callback/${provider}`, authUrl).toString() });
  } catch {
    return failed();
  }

  if (reauth) {
    // Never turn a failed verification into a login or a change of account.
    const result = await callApi(request, "POST", "/auth/reauth/complete", {
      provider: API_PROVIDER[provider], subject: identity.subject, state,
    }, { skipCsrf: true });
    const response = resume(result.status === 204);
    for (const cookie of result.cookies.getAll()) response.cookies.set(cookie);
    return response;
  }

  const device = loginDevice(request);
  const login = await upstream("POST", "/auth/login", {
    body: { provider: API_PROVIDER[provider], subject: identity.subject },
    cookies: previousSession(request),
    clientIp: clientIp(request), headers: device.headers,
  });
  if (login.status === 200 && (login.data as { onboarding_required?: boolean })?.onboarding_required) {
    const response = to(withApprovalReturn("/onboarding/profile", request.cookies.get("oauthNext")?.value));
    clearAccount(response, false);
    if (!beginPending(response, login.setCookie)) return to("/login?error=login_failed");
    clearGithubCookies(response);
    return response;
  }
  const cookies = parseUpstreamCookies(login.setCookie);
  if (login.status !== 200 || !cookies.access || !cookies.refresh) return to("/login?error=login_failed");

  const response = to(sessionPath(request.cookies.get("oauthNext")?.value));
  clearAccount(response, false);
  applySessionCookies(response, cookies, { issueCsrf: true });
  device.remember(response);
  clearGithubCookies(response);
  return response;
}
