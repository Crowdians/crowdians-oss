import { NextResponse, type NextRequest } from "next/server";
import { serverConfig } from "@/server/config";
import { clearPending } from "@/server/session-cookies";
import { upstream } from "@/server/upstream";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const onboardingToken = request.cookies.get("onboardingToken")?.value;
  const result = onboardingToken
    ? await upstream("GET", "/auth/onboarding", { cookies: { onboardingToken } })
    : { status: 401, data: { error: { code: "unauthorized" } } };
  const response = NextResponse.json(result.data, { status: result.status, headers });
  if (result.status === 401) clearPending(response);
  return response;
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get("origin") !== serverConfig().appOrigin) return new NextResponse(null, { status: 403 });
  const onboardingToken = request.cookies.get("onboardingToken")?.value;
  const result = onboardingToken && await upstream("DELETE", "/auth/onboarding", { cookies: { onboardingToken } });
  const status = !result || result.status === 401 ? 204 : result.status;
  const response = new NextResponse(null, { status, headers });
  clearPending(response);
  return response;
}
