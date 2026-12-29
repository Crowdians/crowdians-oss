import { NextRequest, NextResponse } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { markRejected } from "@/server/session-cookies";
import { DELETE, HEAD, POST } from "./route";

vi.mock("server-only", () => ({}));
const upstream = vi.hoisted(() => vi.fn().mockResolvedValue({ status: 204 }));
vi.mock("@/server/upstream", () => ({ upstream }));
vi.mock("@/server/client-ip", () => ({ clientIp: () => "unknown" }));
const post = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("@/lib/http/client", () => ({ createHttpClient: () => ({ post }) }));
vi.mock("@/features/analytics/notice", () => ({ noticeReady: true }));
afterEach(() => vi.unstubAllEnvs());

it("distinguishes an expired guest from a replacement login without sending a visit on HEAD", async () => {
  const origin = "https://stage.example.invalid";
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "stage");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "staging");
  post.mockClear();
  const denied = new NextResponse(null);
  const session = () => "csrfToken=" + crypto.randomUUID() + "; accessToken=" + crypto.randomUUID();
  const old = session();
  markRejected(new NextRequest(origin, { headers: { cookie: old } }), denied);
  const check = (cookie: string, method: "HEAD" | "POST") => {
    const req = new NextRequest(origin + "/api/analytics", {
      method, headers: { origin, cookie },
      body: method === "HEAD" ? undefined : JSON.stringify({
        event: "guide_viewed", id: crypto.randomUUID(), source: "direct",
      }),
    });
    for (const c of denied.cookies.getAll()) req.cookies.set(c.name, c.value);
    return req;
  };
  const current = session();
  const guest = HEAD(check(old, "HEAD"));
  expect(guest.headers.get("x-session-rejected")).toBe("1");
  expect(guest.headers.get("cache-control")).toContain("no-store");
  expect(HEAD(check(current, "HEAD")).headers.get("x-session-rejected")).toBe("0");
  await POST(check(current, "POST"));
  expect(post).not.toHaveBeenCalled();
  await POST(check(old, "POST"));
  expect(post).toHaveBeenCalledTimes(1);
  post.mockClear();
});

it("forwards only whitelisted events and properties from the production origin", async () => {
  const origin = "https://crowdians.com";
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "production");
  const id = crypto.randomUUID();
  const send = (event: string, from = origin) => POST(new NextRequest(origin + "/api/analytics", {
    method: "POST", headers: { origin: from },
    body: JSON.stringify({ event, id, source: "direct", title: "private" }),
  }));
  await send("signup_completed");
  await send("landing_viewed", "https://stage.example.invalid");
  await send("landing_viewed");
  expect(post).toHaveBeenCalledTimes(1);
  const distinct_id = post.mock.calls[0]?.[1].properties.distinct_id;
  expect(distinct_id).toMatch(/^visitor_[a-f0-9]{64}$/);
  const remove = (value: string, from = origin) => DELETE(new NextRequest(origin + "/api/analytics", {
    method: "DELETE", headers: { origin: from }, body: JSON.stringify({ id: value }),
  }));
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "off");
  expect((await remove(id, "https://stage.example.invalid")).status).toBe(403);
  expect((await remove(distinct_id)).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
  expect((await remove(id)).status).toBe(204);
  expect(upstream).toHaveBeenCalledWith("POST", "/analytics/visitor-deletion", { clientIp: "unknown", body: { distinct_id } });
  expect(post.mock.calls[0]?.[1].properties).not.toHaveProperty("title");
});

it("limits tool categories to landing events and excludes raw campaign fields", async () => {
  const origin = "https://crowdians.com";
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "production");
  post.mockClear();
  const send = (source: unknown, event = "landing_viewed") => POST(new NextRequest(origin + "/api/analytics", {
    method: "POST", headers: { origin },
    body: JSON.stringify({ event, id: crypto.randomUUID(), source, utm_source: "ignore", url: "ignore" }),
  }));
  for (const source of ["decision_log", "claude_code", "codex_en", "codex_ja", "codex"]) {
    expect((await send(source)).status).toBe(204);
    expect(post.mock.lastCall?.[1].properties).toEqual({
      source, distinct_id: expect.stringMatching(/^visitor_[a-f0-9]{64}$/),
      channel: "web", environment: "production", product: "crowdians_mvp",
      $geoip_disable: true, $process_person_profile: true,
    });
  }
  expect((await send("codex_ja", "guide_viewed")).status).toBe(400);
  expect((await send("decision_log", "setup_prompt_copied")).status).toBe(400);
  for (const source of ["codex_other", "unknown", "toString", ["codex_en"], null]) {
    expect((await send(source)).status).toBe(400);
  }
  expect(post).toHaveBeenCalledTimes(5);
  post.mockClear();
});

it.each([429, 502])("keeps visitor deletion retryable on upstream %i", async status => {
  const origin = "https://crowdians.com";
  vi.stubEnv("AUTH_URL", origin);
  upstream.mockResolvedValueOnce({ status });
  const response = await DELETE(new NextRequest(origin + "/api/analytics", {
    method: "DELETE", headers: { origin }, body: JSON.stringify({ id: crypto.randomUUID() }),
  }));
  expect(response.status).toBe(503);
});

it("isolates staging capture and allows same-origin withdrawal", async () => {
  const origin = "https://stage.example.invalid";
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "stage");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  const request = (method: string) => new NextRequest(origin + "/api/analytics", {
    method, headers: { origin },
    body: JSON.stringify({ event: "landing_viewed", id: crypto.randomUUID(), source: "direct" }),
  });
  post.mockClear();
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "production");
  await POST(request("POST"));
  expect(post).not.toHaveBeenCalled();
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ENVIRONMENT", "staging");
  await POST(request("POST"));
  expect(post.mock.calls[0]?.[1].properties.environment).toBe("staging");
  expect((await DELETE(request("DELETE"))).status).toBe(204);
});
