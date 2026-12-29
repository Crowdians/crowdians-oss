import { messages } from "@/constants/messages";
import { AppError } from "@/lib/http/app-error";

export const errorCode = (error: unknown) => (error instanceof AppError ? error.code : undefined);

// 화면 전체에 보이는 일반 오류 문구. 필드별 문구가 있는 코드는 각 폼에서 먼저 처리한다.
export function generalAuthMessage(error: unknown, msg: (key: string, ...values: unknown[]) => string): string {
  switch (errorCode(error)) {
    case "password_blocked":
      return msg(messages.auth.passwordBlocked);
    case "resend_cooldown":
      return error instanceof AppError && error.status === 429 && error.retryAfterSeconds
        ? msg(messages.auth.resendCooldown, error.retryAfterSeconds)
        : msg(messages.auth.rateLimited);
    case "reset_limited":
    case "mail_limited":
      return error instanceof AppError && error.retryAfterSeconds
        ? msg(error.code === "mail_limited" ? messages.auth.mailLimited : messages.auth.resetLimited, Math.ceil(error.retryAfterSeconds / 3600))
        : msg(messages.auth.rateLimited);
    case "rate_limited":
      return msg(messages.auth.rateLimited);
    case "mail_unavailable":
      return msg(messages.auth.mailUnavailable);
    default:
      return msg(messages.auth.failed);
  }
}
