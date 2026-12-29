import { interestOptions, occupationOptions } from "./model/options";
import { browserClient } from "@/lib/http/client";
import { toBirthDate } from "./model/birth-date";
import type { OnboardingApi } from "./api";

export function createOnboardingApi(): OnboardingApi {
  return {
    async checkPending() {
      const { data } = await browserClient.get<{ onboarding_required: boolean }>("/auth/onboarding");
      return data.onboarding_required;
    },
    async cancelPending() {
      await browserClient.delete("/auth/onboarding");
    },
    async saveProfile({ nickname, birth, occupations, avatar }) {
      await browserClient.post("/auth/onboarding/complete", {
        nickname,
        birth_date: toBirthDate(birth),
        occupations: occupationOptions.normalizeAll(occupations),
      });
      if (avatar) {
        const form = new FormData();
        form.append("file", avatar);
        try {
          await browserClient.post("/users/me/profile/image", form);
        } catch {
          return false; // 가입 완료 후 이미지 실패로 가입을 다시 요청하지 않는다.
        }
      }
      return true;
    },
    async getInterests() {
      const { data } = await browserClient.get<{ interests: string[]; recent_experience: string | null }>("/users/me/interests");
      return { interests: interestOptions.normalizeAll(data.interests), recentExperience: data.recent_experience ?? "" };
    },
    async getInterestSuggestions() {
      const { data } = await browserClient.get<string[]>("/users/me/interests/suggestions");
      return interestOptions.normalizeAll(data);
    },
    async saveInterests({ interests, recentExperience }) {
      await browserClient.put("/users/me/interests", { interests: interestOptions.normalizeAll(interests), recent_experience: recentExperience.trim() === "" ? null : recentExperience });
    },
  };
}
