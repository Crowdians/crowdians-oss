import type { NextRequest } from "next/server";
import { callApi } from "@/server/api-gateway";
import { applySessionCookies, CSRF_COOKIE } from "@/server/session-cookies";

// /api/auth 아래에서 refresh 쿠키까지 확인한 뒤 401일 때만 승인 탭이 로그인으로 이동한다.
export async function GET(request: NextRequest) {
  const response = await callApi(request, "GET", "/users/me");
  if (response.ok && !request.cookies.has(CSRF_COOKIE)) {
    applySessionCookies(response, {}, { issueCsrf: true });
  }
  return response;
}
