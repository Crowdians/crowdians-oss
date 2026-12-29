import type { Locale } from "@/i18n/locale";
import { interestOptions } from "./options";

export const INTEREST_LIMIT = 10;
export const INTEREST_LENGTH = 50;

const key = (value: string) => value.trim().normalize("NFC").toLowerCase();

// 같은 추천 항목의 코드와 한영 라벨은 동일한 태그로 취급한다.
function aliases(value: string) {
  return [value, interestOptions.label(value, "ko"), interestOptions.label(value, "en")].map(key);
}

export function interestChoices(selected: string[], suggestions: string[], draft: string, locale: Locale) {
  const query = key(draft);
  const selectedKeys = new Set(selected.flatMap(aliases));
  const exact = suggestions.find((tag) => aliases(tag).includes(query));
  const duplicate = selectedKeys.has(query) || (exact && aliases(exact).some((name) => selectedKeys.has(name)));
  const tooLong = [...draft.trim()].length > INTEREST_LENGTH;
  const available = suggestions.filter((tag) => !aliases(tag).some((name) => selectedKeys.has(name)));
  const matches = query
    ? available.filter((tag) => key(interestOptions.label(tag, locale)).includes(query) || tag === exact)
    : available;
  const options = matches.map((value) => ({ value, custom: false }));
  if (query && !exact && !duplicate && !tooLong) options.push({ value: draft.trim(), custom: true });
  return { options, tooLong, defaultIndex: Math.max(0, matches.indexOf(exact ?? "")) };
}
