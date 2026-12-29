import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ACCESS_COOKIE } from "@/server/session-cookies";
import { GET } from "./route";

const features = vi.hoisted(() => ({ GITHUB_LINK_ENABLED: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/constants/features", () => features);

const origin = "https://crowdians.com";
const open = () => GET(new NextRequest(origin + "/api/connections/github/login?repository_id=" + crypto.randomUUID(), {
  headers: { cookie: ACCESS_COOKIE + "=test" },
}));

beforeEach(() => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://127.0.0.1:8000/api/v1");
  vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "test");
  vi.stubEnv("GITHUB_CLIENT_ID", "test");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "test");
});
afterEach(() => vi.unstubAllEnvs());

it("연결 기능이 꺼져 있으면 GitHub로 보내지 않고 쿠키도 만들지 않는다", async () => {
  features.GITHUB_LINK_ENABLED = false;
  const response = await open();
  expect(response.status).toBe(404);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("연결 기능을 켜면 GitHub 승인 화면으로 보낸다", async () => {
  features.GITHUB_LINK_ENABLED = true;
  const response = await open();
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?/);
});
