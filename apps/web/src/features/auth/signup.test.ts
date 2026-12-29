import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/email/[action]/route";
import { callEmailApi } from "@/server/email-gateway";
import { browserClient } from "@/lib/http/client";
import { createAuthApi } from "./http-api";

vi.mock("@/server/email-gateway", () => ({ callEmailApi: vi.fn() }));
vi.mock("@/server/session-cookies", () => ({ SIGNUP_COOKIE: "signupToken", RESET_COOKIE: "resetToken" }));

it("forwards the signup binding when the form is submitted again", async () => {
  const request = new NextRequest("https://example.com/api/auth/email/signup", { method: "POST", body: "{}" });
  await POST(request, { params: Promise.resolve({ action: "signup" }) });
  expect(callEmailApi).toHaveBeenCalledWith(request, "/auth/email/signup", expect.objectContaining({ forwardCookies: ["signupToken"] }));
});

it("preserves the original deadlines on resumed signup", async () => {
  const email = "signup@example.com";
  const now = Date.now();
  const expiresAt = now + 257000;
  const resendAt = now + 17000;
  const post = vi.spyOn(browserClient, "post").mockResolvedValueOnce({
    data: { email, expires_at: new Date(expiresAt).toISOString(), resend_at: new Date(resendAt).toISOString() },
  });
  try {
    expect(await createAuthApi().signUp({ email, password: "" })).toEqual({ email, expiresAt, resendAt });
  } finally {
    post.mockRestore();
  }
});
