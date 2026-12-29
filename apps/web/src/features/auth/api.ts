import { createAuthApi } from "./http-api";

export type VerifyPurpose = "signup" | "password-reset";
export type Credentials = { email: string; password: string };
export type LoginResult = Account | { pending: true };
export type Account = { id: string; displayName: string; onboardingSteps: string[] };
/** 인증번호 발송 결과. 시각은 epoch 밀리초다. */
export type Delivery = { email: string; expiresAt: number; resendAt: number };

// 모든 호출은 같은 출처 BFF(/api/auth/email/*)를 거친다. 가입·재설정 확인 쿠키는 BFF가 관리한다.
export interface AuthApi {
  login(credentials: Credentials): Promise<LoginResult>;
  signUp(credentials: Credentials): Promise<Delivery>;
  requestPasswordReset(email: string): Promise<Delivery>;
  resendVerification(input: { email: string; purpose: VerifyPurpose }): Promise<Delivery>;
  /** 가입 확인은 대기 상태 또는 완료된 계정을 반환한다. 재설정 확인은 계정 없이 성공만 알린다. */
  verifyEmail(input: { email: string; code: string; purpose: VerifyPurpose }): Promise<LoginResult | null>;
  resetPassword(input: { password: string }): Promise<void>;
}

export const authApi: AuthApi = createAuthApi();
