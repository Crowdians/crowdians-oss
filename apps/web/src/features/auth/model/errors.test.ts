import { AxiosError } from "axios";
import { expect, it } from "vitest";
import { translator } from "@/i18n/messages";
import { createHttpClient } from "@/lib/http/client";
import { generalAuthMessage } from "./errors";

it.each(["signup", "password-reset/confirm"])("explains a blocked password in both languages for %s", async (path) => {
  const client = createHttpClient({
    adapter: async (config) => {
      throw new AxiosError("Unprocessable Entity", undefined, config, undefined, {
        config, status: 422, statusText: "Unprocessable Entity", headers: {},
        data: { error: { code: "password_blocked" } },
      });
    },
  });
  const error = await client.post(`/auth/email/${path}`).catch((cause: unknown) => cause);
  expect(generalAuthMessage(error, translator("ko"))).toContain("다른 비밀번호를 입력해 주세요.");
  expect(generalAuthMessage(error, translator("en"))).toContain("Choose a different password.");
});

async function cooldown(header?: string, code = "resend_cooldown") {
  const client = createHttpClient({
    adapter: async (config) => {
      throw new AxiosError("Too many requests", undefined, config, undefined, {
        config, status: 429, statusText: "Too Many Requests",
        headers: header === undefined ? {} : { "retry-after": header },
        data: { error: { code } },
      });
    },
  });
  return client.post("/auth/email/signup").catch((error: unknown) => error);
}

it("shows the retry delay in the selected language", async () => {
  const error = await cooldown("37");
  expect(generalAuthMessage(error, translator("ko"))).toBe("이미 인증 코드를 보냈어요. 37초 뒤에 다시 보낼 수 있어요");
  expect(generalAuthMessage(error, translator("en"))).toBe("We already sent a verification code. You can resend it in 37s.");
});

it.each([undefined, "0", "-1", "1.5", "invalid"])("falls back without positive seconds (%s)", async (header) => {
  expect(generalAuthMessage(await cooldown(header), translator("ko"))).toBe("잠시 후 다시 시도해 주세요");
});

it("keeps unrelated rate limits generic", async () => {
  expect(generalAuthMessage(await cooldown("30", "rate_limited"), translator("ko"))).toBe("잠시 후 다시 시도해 주세요");
});

it("shows the remaining hours when password resets are blocked", async () => {
  const day = await cooldown("86400", "reset_limited");
  expect(generalAuthMessage(day, translator("ko"))).toBe("비밀번호 재설정 시도 횟수를 초과했어요. 약 24시간 뒤에 다시 시도해 주세요");
  expect(generalAuthMessage(day, translator("en"))).toBe("Too many password reset attempts. Try again in about 24 hours.");
  const soon = await cooldown("60", "reset_limited");
  expect(generalAuthMessage(soon, translator("ko"))).toBe("비밀번호 재설정 시도 횟수를 초과했어요. 약 1시간 뒤에 다시 시도해 주세요");
  expect(generalAuthMessage(soon, translator("en"))).toBe("Too many password reset attempts. Try again in about 1 hour.");
  expect(generalAuthMessage(await cooldown(undefined, "reset_limited"), translator("ko"))).toBe("잠시 후 다시 시도해 주세요");
});

it("shows the remaining hours when verification emails are blocked", async () => {
  const day = await cooldown("86400", "mail_limited");
  expect(generalAuthMessage(day, translator("ko"))).toBe("인증 메일 발송 횟수를 초과했어요. 약 24시간 뒤에 다시 시도해 주세요");
  expect(generalAuthMessage(day, translator("en"))).toBe("Too many verification emails. Try again in about 24 hours.");
  expect(generalAuthMessage(await cooldown("60", "mail_limited"), translator("en"))).toBe("Too many verification emails. Try again in about 1 hour.");
});
