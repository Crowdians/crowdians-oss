import { browserClient } from "@/lib/http/client";
import type { Account, AuthApi, Delivery } from "./api";

type LoginDto = AccountDto | { onboarding_required: true };
type AccountDto = { id: string; display_name: string; onboarding_steps: string[] };
type DeliveryDto = { email: string; expires_at: string; resend_at: string };

const toAccount = (dto: AccountDto): Account => ({ id: dto.id, displayName: dto.display_name, onboardingSteps: dto.onboarding_steps });
const toDelivery = (dto: DeliveryDto): Delivery => ({ email: dto.email, expiresAt: Date.parse(dto.expires_at), resendAt: Date.parse(dto.resend_at) });

export function createAuthApi(): AuthApi {
  return {
    async login(credentials) {
      const { data } = await browserClient.post<LoginDto>("/auth/email/login", credentials);
      return "onboarding_required" in data ? { pending: true } : toAccount(data);
    },
    async signUp(credentials) {
      const { data } = await browserClient.post<DeliveryDto>("/auth/email/signup", credentials);
      return toDelivery(data);
    },
    async requestPasswordReset(email) {
      const { data } = await browserClient.post<DeliveryDto>("/auth/email/password-reset-request", { email });
      return toDelivery(data);
    },
    async resendVerification(input) {
      const { data } = await browserClient.post<DeliveryDto>("/auth/email/resend", input);
      return toDelivery(data);
    },
    async verifyEmail(input) {
      const { data } = await browserClient.post<LoginDto | { verified: true }>("/auth/email/verify", input);
      if ("verified" in data) return null;
      return "onboarding_required" in data ? { pending: true } : toAccount(data);
    },
    async resetPassword(input) {
      await browserClient.post("/auth/email/password-reset-confirm", input);
    },
  };
}
