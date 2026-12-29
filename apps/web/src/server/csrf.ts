import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { serverConfig } from "./config";
import { CSRF_COOKIE } from "./session-cookies";

function forbidden(code: string) {
  return NextResponse.json({ error: { code, message: code.replaceAll("_", " ") } }, { status: 403, headers: { "Cache-Control": "no-store" } });
}

function equal(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// 쓰기 요청: Origin이 앱 출처와 같고, CSRF 쿠키와 헤더가 일치해야 한다.
export function verifyCsrf(request: NextRequest): NextResponse | null {
  if (request.headers.get("origin") !== serverConfig().appOrigin) return forbidden("csrf_origin");
  const header = request.headers.get("x-csrf-token");
  const cookie = request.cookies.get(CSRF_COOKIE)?.value;
  if (!header || !cookie || !equal(header, cookie)) return forbidden("csrf_token");
  return null;
}
