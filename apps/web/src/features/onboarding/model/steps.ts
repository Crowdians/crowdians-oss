import { approvalReturn, withApprovalReturn } from "@/lib/session-path";
import type { LoginResult } from "@/features/auth/api";

export const ONBOARDING_TRANSITION_KEY = ["onboarding", "transition"] as const;

export function startPathFor(result: LoginResult, next?: string | null) {
  if ("pending" in result) return withApprovalReturn("/onboarding/profile", next);
  return approvalReturn(next) ?? "/home";
}
