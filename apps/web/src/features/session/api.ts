import { browserClient } from "@/lib/http/client";

type Account = { email: string | null; providers: ("google" | "x" | "github")[] };
export type SessionUser = Account & { hasPassword: boolean; id: string; displayName: string; onboardingSteps: string[] };

type MeDto = Account & { has_password: boolean; id: string; display_name: string; onboarding_steps: string[] };

export const fetchSessionUser = () => loadUser("/users/me");
export const fetchCliSession = () => loadUser("/auth/cli-session");

async function loadUser(path: string): Promise<SessionUser> {
  const { data } = await browserClient.get<MeDto>(path);
  return { email: data.email, providers: data.providers, hasPassword: data.has_password, id: data.id, displayName: data.display_name, onboardingSteps: data.onboarding_steps };
}
