import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import type { Home } from "../../model/types";
import { StatCards } from "./StatCards";

const language = vi.hoisted(() => ({ locale: "ko" as "ko" | "en" }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ ...language, t: translator(language.locale) }) }));

it.each([
  ["ko", 103, 100, 1_000_000, "전체 문서", "103개", "기록 공간 1% 사용 (100 MB 중)"],
  ["en", 42, 42, 1_000_000, "Total documents", "42", "Storage: 1% of 100 MB used"],
  ["en", 1, 1, 1_000, "Total documents", "1", "Storage: less than 0.01% of 100 MB used"],
  ["ko", 0, 0, 1_000_000, "전체 문서", "0개", "기록 공간 1% 사용 (100 MB 중)"],
] as const)("%s 문서 %i개의 진행률과 기록 공간 요약을 표시한다", (locale, count, percent, usedBytes, label, value, summary) => {
  language.locale = locale;
  const home: Home = {
    repositoryCount: 1,
    documents: { count, limit: 100 },
    storage: {
      usedBytes, limitBytes: 100_000_000, recordEstimateBytes: 20_000,
      breakdown: { current: usedBytes, history: 0, inbox: 0, restorable: 0 },
      deletedDocuments: 0, deletedRepositories: 0,
    },
    agentReads: { used: 0, limit: 20 },
    submissions: [], recentDocuments: [],
    activity: { daily: {}, todayCreated: 0, dailyMax: 0, longestStreak: 0, currentStreak: 0 },
  };
  const html = renderToStaticMarkup(createElement(StatCards, { home, now: 0 }));
  expect(html).toContain(`>${value}</span>`);
  expect(html).toMatch(new RegExp(`aria-label="${label}"[^>]*aria-valuenow="${percent}"`));
  expect(html).toContain(summary);
  expect(html).not.toMatch(/요금제 미리보기|Preview plans|더 저장 가능|모든 저장소 합산|베타 무제한|Space for about/);
});
