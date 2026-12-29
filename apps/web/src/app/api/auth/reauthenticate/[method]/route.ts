import { NextResponse, type NextRequest } from "next/server";
import { sessionPath } from "@/lib/session-path";
import { callApi } from "@/server/api-gateway";
import { clientIp } from "@/server/client-ip";
import { serverConfig } from "@/server/config";
import { API_PROVIDER, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, authorizationUrl, isConfigured, isOAuthProvider, newPkce } from "@/server/oauth";

export async function POST(request: NextRequest, context: { params: Promise<{ method: string }> }) {
  const { method } = await context.params;
  const body = await request.json().catch(() => null);
  if (method === "password") {
    return callApi(request, "POST", "/auth/email/reauthenticate", { password: body?.password }, {
      headers: { "X-Client-IP": clientIp(request) },
    });
  }
  const headers = { "Cache-Control": "no-store" };
  if (!isOAuthProvider(method) || !isConfigured(method)) return new NextResponse(null, { status: 404, headers });
  const begin = await callApi(request, "POST", "/auth/reauth/start", { provider: API_PROVIDER[method] });
  if (begin.status !== 200) return begin;
  const { state } = await begin.json();
  if (typeof state !== "string" || !state.startsWith(`reauth.${API_PROVIDER[method]}.`)) {
    return new NextResponse(null, { status: 502, headers });
  }
  const { authUrl, secureCookies } = serverConfig();
  const { verifier, challenge } = newPkce();
  const redirectUri = new URL(`/api/auth/callback/${method}`, authUrl).toString();
  const url = authorizationUrl(method, { state, challenge, redirectUri });
  if (method === "google" || method === "github") url.searchParams.set("prompt", "select_account");
  const response = NextResponse.json({ url: url.href }, { headers });
  for (const cookie of begin.cookies.getAll()) response.cookies.set(cookie);
  const opts = { httpOnly: true, secure: secureCookies, sameSite: "lax" as const, path: "/api/auth", maxAge: 300 };
  response.cookies.set(OAUTH_STATE_COOKIE, state, opts);
  response.cookies.set(OAUTH_VERIFIER_COOKIE, verifier, opts);
  response.cookies.set("oauthNext", sessionPath(typeof body?.next === "string" ? body.next : null), opts);
  return response;
}
