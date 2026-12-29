import "server-only";
import type { NextResponse } from "next/server";
import { clearPending, clearSessionCookies, REFRESH_COOKIE_PATH, SIGNUP_COOKIE, RESET_COOKIE } from "@/server/session-cookies";
import { GITHUB_COOKIE_PATH, OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, GITHUB_TOKEN_COOKIE } from "@/server/oauth";

export function clearGithubCookies(response: NextResponse) {
  // OAuth 쿠키 이름이 로그인과 동일해서 경로별 헤더를 따로 추가한다.
  for (const name of [GITHUB_TOKEN_COOKIE, "githubReturn", OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE]) {
    response.headers.append("Set-Cookie", name + "=; Path=" + GITHUB_COOKIE_PATH + "; Max-Age=0; HttpOnly; SameSite=Lax");
  }
}

export function clearAccount(response: NextResponse, includeGithub = true) {
  clearPending(response);
  clearSessionCookies(response);
  for (const name of [SIGNUP_COOKIE, RESET_COOKIE, "oauthNext", OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE]) {
    response.cookies.delete({ name, path: REFRESH_COOKIE_PATH });
  }
  if (includeGithub) clearGithubCookies(response);
}
