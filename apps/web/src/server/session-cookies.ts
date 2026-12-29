import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { IDLE_COOKIE } from "@/lib/session-idle";
import { serverConfig } from "./config";

export const ACCESS_COOKIE = "accessToken";
export const REFRESH_COOKIE = "refreshToken";
export const CSRF_COOKIE = "csrfToken";
const REJECTED_COOKIE = "crowdiansRejected";
const CSRF_MAX_AGE = 60 * 60 * 24 * 30;
/** refresh 쿠키는 BFF 인증 경로(/api/auth/*)에만 전송한다. */
export const REFRESH_COOKIE_PATH = "/api/auth";

export const SIGNUP_COOKIE = "signupToken";
export const RESET_COOKIE = "resetToken";
const BINDING_COOKIES = new Set([SIGNUP_COOKIE, RESET_COOKIE]);

// Only the authentication endpoints that replace this browser's session need these.
export function previousSession(request: NextRequest) {
  const cookies: Record<string, string> = {};
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
    const value = request.cookies.get(name)?.value;
    if (value && /^[a-zA-Z0-9_.-]+$/.test(value)) cookies[name] = value;
  }
  return cookies;
}

type ParsedCookie = { name: string; value: string; maxAge: number; deleted: boolean };

function parseLine(line: string): ParsedCookie | null {
  const [pair, ...attrs] = line.split(";").map((part) => part.trim());
  if (!pair) return null;
  const eq = pair.indexOf("=");
  if (eq < 1) return null;
  const maxAgeAttr = attrs.find((a) => a.toLowerCase().startsWith("max-age="));
  const maxAge = maxAgeAttr ? Number(maxAgeAttr.slice("max-age=".length)) : Number.NaN;
  const value = pair.slice(eq + 1);
  return { name: pair.slice(0, eq), value, maxAge, deleted: !value || (Number.isFinite(maxAge) && maxAge <= 0) };
}

export type SessionCookies = {
  access?: { value: string; maxAge: number };
  refresh?: { value: string; maxAge: number };
};

// API의 Set-Cookie에서 토큰과 Max-Age만 읽는다. 속성(경로·도메인)은 BFF가 다시 정한다.
export function parseUpstreamCookies(setCookie: string[] | undefined): SessionCookies {
  const out: SessionCookies = {};
  for (const line of setCookie ?? []) {
    const cookie = parseLine(line);
    if (!cookie || cookie.deleted || !Number.isFinite(cookie.maxAge)) continue; // 삭제 쿠키는 무시
    if (cookie.name === ACCESS_COOKIE) out.access = { value: cookie.value, maxAge: cookie.maxAge };
    else if (cookie.name === REFRESH_COOKIE) out.refresh = { value: cookie.value, maxAge: cookie.maxAge };
  }
  return out;
}

// 가입·재설정 확인용 HttpOnly 쿠키(signupToken, resetToken)를 BFF 인증 경로(/api/auth)로 옮겨 전달한다.
// API는 /api/v1/auth 경로로 발급하므로 브라우저가 BFF로 다시 보내려면 경로 변환이 필요하다.
export function relayBindingCookies(response: NextResponse, setCookie: string[] | undefined) {
  for (const line of setCookie ?? []) {
    const cookie = parseLine(line);
    if (!cookie || !BINDING_COOKIES.has(cookie.name)) continue;
    if (cookie.deleted) response.cookies.set({ name: cookie.name, value: "", path: REFRESH_COOKIE_PATH, maxAge: 0, ...base() });
    else response.cookies.set({ name: cookie.name, value: cookie.value, path: REFRESH_COOKIE_PATH, maxAge: Number.isFinite(cookie.maxAge) ? cookie.maxAge : 600, ...base() });
  }
}

function base() {
  return { httpOnly: true, secure: serverConfig().secureCookies, sameSite: "lax" as const };
}

export function applySessionCookies(response: NextResponse, cookies: SessionCookies, options: { issueCsrf?: boolean } = {}) {
  if (cookies.access) response.cookies.set({ name: ACCESS_COOKIE, value: cookies.access.value, path: "/", maxAge: cookies.access.maxAge, ...base() });
  if (cookies.refresh) response.cookies.set({ name: REFRESH_COOKIE, value: cookies.refresh.value, path: REFRESH_COOKIE_PATH, maxAge: cookies.refresh.maxAge, ...base() });
  if (options.issueCsrf) {
    // 이중 제출용: 브라우저 JS가 읽어 X-CSRF-Token 헤더로 보낸다.
    response.cookies.set({ name: CSRF_COOKIE, value: randomBytes(32).toString("base64url"), path: "/", maxAge: CSRF_MAX_AGE, httpOnly: false, secure: serverConfig().secureCookies, sameSite: "lax" });
  }
}

type CookieReader = Pick<NextRequest["cookies"], "get">;

// A delayed 401 must never expire a replacement login's cookies. The hint is
// only for routing, using the two cookies visible outside /api/auth.
function sessionHint(cookies: CookieReader) {
  const access = cookies.get(ACCESS_COOKIE)?.value;
  const csrf = cookies.get(CSRF_COOKIE)?.value;
  if (!access && !csrf) return;
  return createHash("sha256").update(JSON.stringify([access, csrf])).digest("base64url");
}

export function sessionRejected(cookies: CookieReader) {
  const rejected = cookies.get(REJECTED_COOKIE)?.value;
  return Boolean(rejected && rejected === sessionHint(cookies));
}

export function markRejected(request: NextRequest, response: NextResponse, idle = false) {
  const hint = sessionHint(request.cookies);
  if (hint) response.cookies.set(REJECTED_COOKIE, hint, { ...base(), path: "/", maxAge: CSRF_MAX_AGE });
  // All tabs see this non-authentication flag, including the redirected login page.
  if (idle) response.cookies.set(IDLE_COOKIE, "1", {
    path: "/", secure: serverConfig().secureCookies, sameSite: "lax", maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearSessionCookies(response: NextResponse) {
  response.cookies.set({ name: ACCESS_COOKIE, value: "", path: "/", maxAge: 0, ...base() });
  response.cookies.set({ name: REFRESH_COOKIE, value: "", path: REFRESH_COOKIE_PATH, maxAge: 0, ...base() });
  response.cookies.set({ name: CSRF_COOKIE, value: "", path: "/", maxAge: 0, httpOnly: false, secure: serverConfig().secureCookies, sameSite: "lax" });
  response.cookies.set({ name: REJECTED_COOKIE, value: "", path: "/", maxAge: 0, ...base() });
}

// 대기 토큰은 인증 라우트에서만 사용하고 화면 가드에는 상태 표시만 전달한다.
const pendingPath = "/api/auth/onboarding";
export function clearPending(response: NextResponse) {
  response.cookies.delete({ name: "onboardingToken", path: pendingPath });
  response.cookies.delete({ name: "onboardingPending", path: "/" });
}

export function beginPending(response: NextResponse, lines?: string[]) {
  const token = lines?.map(parseLine).find((cookie) => cookie?.name === "onboardingToken" && !cookie.deleted);
  if (!token || !Number.isFinite(token.maxAge)) return false;
  const options = { ...base(), maxAge: Math.min(token.maxAge, 1800) };
  response.cookies.set("onboardingToken", token.value, { ...options, path: pendingPath });
  response.cookies.set("onboardingPending", "1", { ...options, path: "/" });
  return true;
}
