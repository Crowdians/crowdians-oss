import { NextResponse, type NextRequest } from "next/server";
import { verifyCsrf } from "@/server/csrf";
import { REFRESH_COOKIE } from "@/server/session-cookies";
import { clearAccount } from "@/server/clear-account";
import { upstream } from "@/server/upstream";

export async function POST(request: NextRequest) {
  const rejected = verifyCsrf(request);
  if (rejected) return rejected;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  // API 폐기가 실패해도 브라우저 쿠키는 항상 지운다.
  if (refresh) await upstream("POST", "/auth/logout", { cookies: { refreshToken: refresh } });
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  clearAccount(response);
  return response;
}
