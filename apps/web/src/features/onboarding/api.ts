import { createOnboardingApi } from "./http-api";

export type Profile = {
  nickname: string;
  birth: { year: number; month: number; day: number };
  occupations: string[];
  avatar?: File | null;
};
export type Interests = { interests: string[]; recentExperience: string };

// 모든 호출은 같은 출처 BFF(/api/*)를 거친다.
export interface OnboardingApi {
  checkPending(): Promise<boolean>;
  cancelPending(): Promise<void>;
  saveProfile(profile: Profile): Promise<boolean>;
  getInterests(): Promise<Interests>;
  getInterestSuggestions(): Promise<string[]>;
  saveInterests(input: Interests): Promise<void>;
}

export const onboardingApi: OnboardingApi = createOnboardingApi();
