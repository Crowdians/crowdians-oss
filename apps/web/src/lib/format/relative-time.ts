// 제출 시각: 오늘이면 "오늘 10:12", 그 외는 "11월 25일 10:12".
export function formatSubmittedAt(iso: string, now: number = Date.now(), locale = "ko"): string {
  const date = new Date(iso);
  const today = new Date(now);
  const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const sameDay = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
  if (locale === "en") return (sameDay ? "Today" : formatMonthDay(iso, locale)) + " " + date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  return sameDay ? `오늘 ${clock}` : `${date.getMonth() + 1}월 ${date.getDate()}일 ${clock}`;
}

// 타임라인 날짜: 일주일 안은 상대 시간("3일 전"), 그 이전은 "11월 25일".
export function formatTimelineDate(iso: string, now: number = Date.now(), locale = "ko"): string {
  const time = Date.parse(iso);
  if (now - time < 7 * 24 * 60 * 60_000) return formatRelativeTime(iso, now, locale);
  // 타임라인 날짜 머리글과 같은 UTC 날짜를 사용한다.
  const date = new Date(time);
  if (locale === "en") return date.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}

// 타임라인 날짜 머리글: "12월 4일 금요일". 날짜(YYYY-MM-DD)를 그대로 쓴다.
export function formatDayHeading(day: string, locale = "ko"): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  if (locale === "en") return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { month: "long", day: "numeric", weekday: "long", timeZone: "UTC" });
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}월 ${d}일 ${weekday}요일`;
}

// 검색 결과 날짜: "12월 1일".
export function formatMonthDay(iso: string, locale = "ko"): string {
  const date = new Date(iso);
  if (locale === "en") return date.toLocaleDateString(locale, { month: "short", day: "numeric" });
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function formatRelativeTime(iso: string, now: number = Date.now(), language = typeof document === "undefined" ? "ko" : document.documentElement.lang): string {
  const english = /^en(?:-|$)/i.test(language);
  const diff = Math.max(0, now - Date.parse(iso));
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return english ? "just now" : "방금 전";
  if (minutes < 60) return english ? `${minutes}m ago` : `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return english ? `${hours}h ago` : `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 30) return english ? `${days}d ago` : `${days}일 전`;
  const months = Math.floor(days / 30);
  if (months < 12) return english ? `${months}mo ago` : `${months}개월 전`;
  const years = Math.floor(months / 12);
  return english ? `${years}y ago` : `${years}년 전`;
}
