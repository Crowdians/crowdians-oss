import { describe, expect, it } from "vitest";
import { approvalReturn, loginPath, sessionPath, withApprovalReturn } from "./session-path";

describe("review entry", () => {
  const path = "/review?submission_id=00000000-0000-4000-8000-000000000001";
  it("retains the submission link across authentication", () => {
    expect(loginPath(path)).toBe("/login?next=" + encodeURIComponent(path));
    expect(withApprovalReturn("/signup", path)).toBe("/signup?next=" + encodeURIComponent(path));
    expect(sessionPath(path + "&_rsc=abc")).toBe(path);
  });
  it("does not forward malformed or external submission links into onboarding", () => {
    for (const bad of ["/review?submission_id=abc", path + "&next=https://example.com", "//example.com" + path]) {
      expect(approvalReturn(bad)).toBeUndefined();
    }
  });
});
