import { beforeEach, expect, it, vi } from "vitest";
import { browserClient } from "@/lib/http/client";
import { loadProfile, saveProfile, saveSettings, type Profile } from "./api";

vi.mock("@/lib/http/client", () => ({
  browserClient: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
beforeEach(() => { vi.clearAllMocks(); });

const profile: Profile = { nickname: "Sam", birth_date: "2000-01-02", occupations: ["design"], image_id: "img" };

it("normalizes legacy occupation labels when loading", async () => {
  vi.mocked(browserClient.get).mockResolvedValue({ data: { ...profile, occupations: ["디자인"] } });
  expect(await loadProfile()).toEqual(profile);
  expect(browserClient.get).toHaveBeenCalledWith("/users/me/profile");
});

it("sends nothing when the profile is unchanged", async () => {
  await saveProfile(profile, { ...profile });
  for (const method of ["patch", "post", "delete"] as const) expect(browserClient[method]).not.toHaveBeenCalled();
});

it("patches only changed fields and removes the saved image", async () => {
  await saveProfile(profile, { ...profile, nickname: "Max" }, null);
  expect(browserClient.patch).toHaveBeenCalledWith("/users/me/profile", { nickname: "Max" });
  expect(browserClient.delete).toHaveBeenCalledWith("/users/me/profile/image");
});

it("uploads a replacement image", async () => {
  await saveProfile(profile, profile, new File(["x"], "a.png", { type: "image/png" }));
  expect(browserClient.post).toHaveBeenCalledWith("/users/me/profile/image", expect.any(FormData));
  expect(browserClient.delete).not.toHaveBeenCalled();
});

it("still saves interests with the settings profile", async () => {
  const settings = { ...profile, interests: ["ai"], recent_experience: "note" };
  await saveSettings(settings, { ...settings, nickname: "Max", interests: ["ai", "saas"] });
  expect(browserClient.patch).toHaveBeenCalledOnce();
  expect(browserClient.put).toHaveBeenCalledWith("/users/me/interests", { interests: ["ai", "saas"], recent_experience: "note" });
});

it("updates the saved baseline after PATCH succeeds even if image upload fails", async () => {
  let baseline = profile;
  const file = new File(["x"], "a.png", { type: "image/png" });
  vi.mocked(browserClient.post).mockRejectedValueOnce(new Error("upload failed"));
  await expect(saveProfile(baseline, { ...baseline, nickname: "Max" }, file, (saved) => { baseline = saved; })).rejects.toThrow("upload failed");
  expect(baseline.nickname).toBe("Max");
  vi.mocked(browserClient.post).mockResolvedValueOnce({ data: {} });
  await saveProfile(baseline, { ...baseline, nickname: "Sam" }, file, (saved) => { baseline = saved; });
  expect(browserClient.patch).toHaveBeenLastCalledWith("/users/me/profile", { nickname: "Sam" });
  expect(baseline.nickname).toBe("Sam");
});
