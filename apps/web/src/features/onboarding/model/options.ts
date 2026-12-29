import type { Locale } from "@/i18n/locale";

type Labels = Record<string, Record<Locale, string>>;

const occupations = {
  aspiring_founder: { ko: "창업 준비 중", en: "Aspiring founder" },
  frontend_dev: { ko: "프론트엔드 개발", en: "Frontend developer" },
  backend_dev: { ko: "백엔드 개발", en: "Backend developer" },
  founder: { ko: "창업", en: "Founder" },
  freelancer: { ko: "프리랜서", en: "Freelancer" },
  design: { ko: "디자인", en: "Design" },
  planning: { ko: "기획", en: "Product planning" },
  marketing: { ko: "마케팅", en: "Marketing" },
  data_analysis: { ko: "데이터 분석", en: "Data analysis" },
  creator: { ko: "크리에이터", en: "Creator" },
  student: { ko: "학생", en: "Student" },
  other: { ko: "기타", en: "Other" },
} satisfies Labels;

const interests = {
  ai: { ko: "AI", en: "AI" },
  dev_tools: { ko: "개발 도구", en: "Developer tools" },
  saas: { ko: "SaaS", en: "SaaS" },
  ideas: { ko: "아이디어", en: "Ideas" },
  startup: { ko: "창업", en: "Startups" },
  design: occupations.design,
  education: { ko: "교육", en: "Education" },
  marketing: occupations.marketing,
  finance: { ko: "금융", en: "Finance" },
  video: { ko: "영상", en: "Video" },
  image: { ko: "이미지", en: "Images" },
  healthcare: { ko: "헬스케어", en: "Healthcare" },
  commerce: { ko: "커머스", en: "Commerce" },
  content: { ko: "콘텐츠", en: "Content" },
  social: { ko: "소셜", en: "Social" },
  hardware: { ko: "하드웨어", en: "Hardware" },
  news: { ko: "뉴스", en: "News" },
  sports: { ko: "스포츠", en: "Sports" },
  creation: { ko: "창작", en: "Creative work" },
  art: { ko: "예술", en: "Art" },
} satisfies Labels;

function options(labels: Labels) {
  const legacy = new Map(Object.entries(labels).map(([code, label]) => [label.ko, code]));
  const normalize = (value: string) => legacy.get(value) ?? value;
  return {
    codes: Object.keys(labels),
    normalize,
    normalizeAll: (values: string[]) => [...new Set(values.map(normalize))],
    label: (value: string, locale: Locale) => labels[normalize(value)]?.[locale] ?? value,
  };
}

export const occupationOptions = options(occupations);
export const interestOptions = options(interests);
export const OCCUPATIONS = occupationOptions.codes;
export const OCCUPATION_MAX = 3;

export function occupationDisabled(selected: readonly string[], job: string) {
  return selected.length >= OCCUPATION_MAX && !selected.includes(job);
}

export function toggleOccupation(selected: string[], job: string) {
  if (selected.includes(job)) return selected.filter((item) => item !== job);
  return occupationDisabled(selected, job) ? selected : [...selected, job];
}

export const SUGGESTED_INTERESTS = interestOptions.codes;

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 12;

export function isValidDate(year: number, month: number, day: number) {
  const d = new Date(year, month - 1, day);
  return year >= 1900 && d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day && d <= new Date();
}

/** 가입 가능한 최소 만 나이. */
export const MIN_AGE = 14;

/** 선택할 수 있는 가장 늦은 출생 연도(올해 − 14). 이보다 늦으면 어떤 날짜여도 만 14세 미만이다. */
export function latestBirthYear(now = new Date()) {
  return now.getFullYear() - MIN_AGE;
}

export function isAtLeastMinAge(year: number, month: number, day: number, now = new Date()) {
  return new Date(year + MIN_AGE, month - 1, day) <= now;
}
