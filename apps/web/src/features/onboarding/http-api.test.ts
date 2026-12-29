import { expect, it, vi } from "vitest";
import { browserClient } from "@/lib/http/client";
import { onboardingApi } from "./api";

vi.mock("@/lib/http/client", () => ({ browserClient: { get: vi.fn() } }));

it.each([null, "Legacy note"])("loads normalized interests with experience %s", async (experience) => {
  vi.mocked(browserClient.get).mockResolvedValue({ data: { interests: ["AI"], recent_experience: experience } });
  expect(await onboardingApi.getInterests()).toEqual({ interests: ["ai"], recentExperience: experience ?? "" });
  expect(browserClient.get).toHaveBeenCalledWith("/users/me/interests");
});

it("propagates load failures instead of returning an empty form", async () => {
  const error = new Error("Unavailable");
  vi.mocked(browserClient.get).mockRejectedValueOnce(error);
  await expect(onboardingApi.getInterests()).rejects.toBe(error);
});
