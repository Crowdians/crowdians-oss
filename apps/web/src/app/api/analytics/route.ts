import { clientIp } from "@/server/client-ip";
import { createHash } from "node:crypto";
import { upstream } from "@/server/upstream";
import { sessionRejected } from "@/server/session-cookies";
import { type NextRequest } from "next/server";
import { noticeReady } from "@/features/analytics/notice";
import { isVisitSource } from "@/features/analytics/visit-source";
import { createHttpClient } from "@/lib/http/client";

function productionOrigin(origin: string) {
  return /^https:\/\/(www\.)?crowdians\.com$/.test(origin);
}

function visitorId(id: unknown) {
  if (typeof id !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)) return null;
  // Never let a browser target a member ID or submit a PostHog ID for deletion.
  return "visitor_" + createHash("sha256").update(id).digest("hex");
}

export async function DELETE(request: NextRequest) {
  const origin = process.env.AUTH_URL;
  if (!origin || request.headers.get("origin") !== origin || (!productionOrigin(origin) && origin !== "https://stage.example.invalid")) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  const distinct_id = visitorId(body?.id);
  if (!distinct_id) return new Response(null, { status: 400 });
  const result = await upstream("POST", "/analytics/visitor-deletion", { clientIp: clientIp(request), body: { distinct_id } });
  return new Response(null, { status: result.status === 204 ? 204 : 503 });
}

// The static guest pages cannot read the HttpOnly rejection hint. This check
// neither refreshes a session nor sends any event to the analytics service.
export function HEAD(request: NextRequest) {
  return new Response(null, { status: 204, headers: {
    "Cache-Control": "private, no-store",
    "X-Session-Rejected": sessionRejected(request.cookies) ? "1" : "0",
  } });
}

export async function POST(request: NextRequest) {
  const origin = process.env.AUTH_URL;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const environment = process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT;
  const allowed = environment === "staging"
    ? origin === "https://stage.example.invalid"
    : environment === "production" && !!origin && productionOrigin(origin);
  if (!noticeReady || !allowed ||
      !origin || request.headers.get("origin") !== origin ||
      !key || !host || host !== "https://us.i.posthog.com" ||
      ((request.cookies.has("accessToken") || request.cookies.has("csrfToken")) &&
       !sessionRejected(request.cookies))) return new Response(null, { status: 204 });
  const body = await request.json().catch(() => null);
  const distinct_id = visitorId(body?.id);
  if (!["landing_viewed", "guide_viewed", "setup_prompt_copied"].includes(body?.event) ||
      !distinct_id ||
      !isVisitSource(body.event, body.source)) return new Response(null, { status: 400 });
  // No browser headers, URLs, tokens or arbitrary client properties leave this server.
  await createHttpClient({ baseURL: host, timeout: 2000, maxRedirects: 0 }).post("/i/v0/e/", {
    api_key: key, event: body.event,
    properties: { distinct_id, source: body.source, channel: "web", environment,
      product: "crowdians_mvp", $geoip_disable: true, $process_person_profile: true },
  }).catch(() => {});
  return new Response(null, { status: 204 });
}
