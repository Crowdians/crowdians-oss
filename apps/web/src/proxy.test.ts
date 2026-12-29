import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { proxy } from "./proxy";
import { ACCESS_COOKIE } from "./server/session-cookies";

vi.mock("server-only", () => ({}));

function visit(path: string, cookie = "") {
  const response = proxy(new NextRequest("https://app.test" + path, { headers: { cookie } }));
  const location = response.headers.get("location");
  return location && location.replace("https://app.test", "");
}

it("lets pending sign-ups and signed-in users open the onboarding profile", () => {
  expect(visit("/onboarding/profile", "onboardingPending=1")).toBeNull();
  expect(visit("/onboarding/profile", `${ACCESS_COOKIE}=token`)).toBeNull();
});

it("renews an expired session before returning to the profile", () => {
  expect(visit("/onboarding/profile", "csrfToken=csrf")).toBe("/api/auth/refresh?next=%2Fonboarding%2Fprofile");
});

it("sends visitors without a session to login and keeps the approval return", () => {
  expect(visit("/onboarding/profile")).toBe("/login");
  expect(visit("/onboarding/profile?next=/cli/authorize")).toBe("/login?next=%2Fcli%2Fauthorize");
});

it("keeps pending sign-ups on the profile step", () => {
  expect(visit("/onboarding/interests", "onboardingPending=1")).toBe("/onboarding/profile");
});

it.each(["ko", "en"])("routes HTTPS guests internally to the %s landing page", async locale => {
  const { unstable_getResponseFromNextConfig } = await import("next/experimental/testing/server");
  const { default: config } = await import("../next.config");
  const url = "https://localhost:3000/";
  const response = proxy(new NextRequest(url, { headers: {
    "x-forwarded-proto": "https", "accept-language": locale, "x-landing-locale": "invalid",
  } }));
  expect(response.headers.has("x-middleware-rewrite")).toBe(false);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const routed = await unstable_getResponseFromNextConfig({
    url, nextConfig: config("test"),
    headers: { "x-landing-locale": response.headers.get("x-middleware-request-x-landing-locale")! },
  });
  expect(routed.headers.get("x-middleware-rewrite")).toBe(url + "landing/" + locale);
});

it("redirects through the configured public origin behind Caddy", () => {
  vi.stubEnv("AUTH_URL", "https://stage.example.invalid");
  try {
    for (const [path, cookie, target] of [
      ["/", ACCESS_COOKIE + "=present", "/home"],
      ["/home", "", "/api/auth/refresh?next=%2Fhome"],
      ["/cli/authorize?user_code=example", "", "/cli/authorize"],
    ] as const) {
      const response = proxy(new NextRequest("https://localhost:3000" + path, {
        headers: { cookie, "x-forwarded-proto": "https" },
      }));
      expect(response.headers.get("location")).toBe("https://stage.example.invalid" + target);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each(["/en/docs", "/en/docs/cli", "/en/terms", "/en/privacy"])("honors the language in %s without changing preferences", async path => {
  const { unstable_getResponseFromNextConfig } = await import("next/experimental/testing/server");
  const { default: config } = await import("../next.config");
  const url = "https://app.test" + path;
  const response = proxy(new NextRequest(url, { headers: { cookie: "locale=ko" } }));
  expect(response.headers.get("x-middleware-request-cookie")).toContain("locale=en");
  expect(response.headers.get("set-cookie")).toBeNull();
  const route = await unstable_getResponseFromNextConfig({ url, nextConfig: config("test") });
  expect(route.headers.get("x-middleware-rewrite")).toBe(url.replace("/en/", "/"));
});
