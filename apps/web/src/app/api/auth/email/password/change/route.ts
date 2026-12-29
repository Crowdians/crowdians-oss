import type { NextRequest } from "next/server";
import { callApi } from "@/server/api-gateway";
import { clientIp } from "@/server/client-ip";
import { REFRESH_COOKIE_PATH, RESET_COOKIE } from "@/server/session-cookies";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const response = await callApi(request, "POST", "/auth/email/password/change", body, {
    headers: { "X-Client-IP": clientIp(request) },
  });
  if (response.status === 204) response.cookies.delete({ name: RESET_COOKIE, path: REFRESH_COOKIE_PATH });
  return response;
}
