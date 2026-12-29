import { NextResponse, type NextRequest } from "next/server";
import { clientIp } from "@/server/client-ip";
import { serverConfig } from "@/server/config";
import { loginDevice } from "@/server/login-device";
import { applySessionCookies, clearPending, parseUpstreamCookies, previousSession } from "@/server/session-cookies";
import { upstream } from "@/server/upstream";

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get("origin") !== serverConfig().appOrigin) return new NextResponse(null, { status: 403 });
  const onboardingToken = request.cookies.get("onboardingToken")?.value;
  const device = loginDevice(request);
  const body = await request.json().catch(() => null);
  const result = onboardingToken
    ? await upstream("POST", "/auth/onboarding/complete", {
        cookies: { ...previousSession(request), onboardingToken }, clientIp: clientIp(request), headers: device.headers,
        body: { nickname: body?.nickname, birth_date: body?.birth_date, occupations: body?.occupations },
      })
    : { status: 401, data: { error: { code: "unauthorized" } } };
  const response = NextResponse.json(result.data, { status: result.status, headers });
  if (result.status === 401 || result.status === 200) clearPending(response);
  if (result.status === 200) {
    const session = parseUpstreamCookies(result.setCookie);
    if (!session.access || !session.refresh) return NextResponse.json({ error: { code: "login_failed" } }, { status: 502, headers });
    applySessionCookies(response, session, { issueCsrf: true });
    device.remember(response);
  }
  return response;
}
