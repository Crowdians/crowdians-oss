import en from "./en.json";
import type { Locale } from "./locale";

// Use Korean source strings as message keys. User-authored content is never translated.
export type MessageKey = keyof typeof en;

const ENGLISH_SINGULAR: Partial<Record<MessageKey, string>> = {
  "저장소 {0}개 선택됨": "1 repository selected",
  "저장소 {0}개": "1 repository",
  "후보 {0}개를 등록했어요": "1 draft added",
  "{0}일": "1 day",
  "{0}일 연속": "1 day",
  "{0}개 백링크": "1 backlink",
  "제출 묶음 · 후보 {0}개": "Submission · 1 draft",
  "후보 {0}개 모두 등록": "Add 1 draft",
  "약 {0}개 더 저장 가능": "Space for about 1 more record",
  "검토함 · 대기 후보 {0}개": "Inbox · 1 pending candidate",
  "저장소 {0}개를 골랐어요.": "1 repository selected.",
  "비밀번호 재설정 시도 횟수를 초과했어요. 약 {0}시간 뒤에 다시 시도해 주세요": "Too many password reset attempts. Try again in about 1 hour.",
  "인증 메일 발송 횟수를 초과했어요. 약 {0}시간 뒤에 다시 시도해 주세요": "Too many verification emails. Try again in about 1 hour.",
  "추천이 확실하지 않은 후보가 {0}개 있어요.": "AI isn’t sure about the type of 1 draft.",
};

function createTranslator(locale: Locale) {
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return (key: string, ...values: unknown[]) => {
    if (locale === "en" && values[0] === 1 && Object.hasOwn(ENGLISH_SINGULAR, key)) {
      return ENGLISH_SINGULAR[key as MessageKey]!;
    }
    const template = locale === "en" && Object.hasOwn(en, key) ? en[key as MessageKey] : key;
    return values.length ? template.replace(/\{(\d+)\}/g, (_, index) => {
      const value = values[Number(index)];
      return typeof value === "number" ? numbers.format(value) : String(value ?? "");
    }) : template;
  };
}

const translators = { ko: createTranslator("ko"), en: createTranslator("en") };
export const translator = (locale: Locale) => translators[locale];
