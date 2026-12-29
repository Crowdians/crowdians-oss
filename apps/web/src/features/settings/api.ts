import { interestOptions, occupationOptions } from "@/features/onboarding/model/options";
import { browserClient } from "@/lib/http/client";

export type Profile = { nickname: string | null; birth_date: string | null; occupations: string[]; image_id: string | null };
type Interests = { interests: string[]; recent_experience: string | null };
export type Settings = Profile & Interests;

export async function loadSettings(): Promise<Settings> {
  const [profile, tags] = await Promise.all([
    loadProfile(),
    browserClient.get<Interests>("/users/me/interests"),
  ]);
  return {
    ...profile, ...tags.data,
    interests: interestOptions.normalizeAll(tags.data.interests),
  };
}

export async function loadProfile(): Promise<Profile> {
  const { data } = await browserClient.get<Profile>("/users/me/profile");
  return { ...data, occupations: occupationOptions.normalizeAll(data.occupations) };
}

/** Saves only what changed. `image` is undefined when untouched and null when removed. */
export async function saveProfile(initial: Profile, next: Profile, image?: File | null, onPatch?: (saved: Profile) => void) {
  const changes = {
    ...(initial.nickname !== next.nickname && { nickname: next.nickname }),
    ...(initial.birth_date !== next.birth_date && { birth_date: next.birth_date }),
    ...(initial.occupations.join() !== next.occupations.join() && { occupations: occupationOptions.normalizeAll(next.occupations) }),
  };
  if (Object.keys(changes).length) {
    await browserClient.patch("/users/me/profile", changes);
    onPatch?.({ ...initial, ...changes });
  }
  if (image) {
    const form = new FormData();
    form.append("file", image);
    await browserClient.post("/users/me/profile/image", form);
  } else if (image === null && initial.image_id) {
    await browserClient.delete("/users/me/profile/image");
  }
}

export async function saveSettings(initial: Settings, next: Settings, image?: File | null) {
  if (JSON.stringify(initial.interests) !== JSON.stringify(next.interests)) {
    await browserClient.put("/users/me/interests", { interests: interestOptions.normalizeAll(next.interests), recent_experience: initial.recent_experience });
  }
  await saveProfile(initial, next, image);
}

export async function withdraw() {
  await browserClient.delete("/users/me");
}

export async function changePassword(current: string, next: string) {
  await browserClient.post("/auth/email/password/change", { current_password: current, new_password: next });
}

export async function logout(all = false) {
  await browserClient.post(all ? "/auth/logout-all" : "/auth/logout");
}

export async function disconnectGithub() {
  await browserClient.delete("/connections/github");
}
