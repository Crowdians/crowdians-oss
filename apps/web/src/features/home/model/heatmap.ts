export type HeatCell = { date: string; count: number } | null;
export type Heatmap = { weeks: HeatCell[][]; monthLabels: { week: number; label: string }[] };

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
};

/** 색 단계: 0 없음, 1 = 1건, 2 = 2~3건, 3 = 4건 이상. */
export const levelFor = (count: number): 0 | 1 | 2 | 3 => (count <= 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3);

// 일별 건수를 주(열) × 요일(행, 일요일 시작) 격자로 만든다. 월 라벨은 그 달 1일이 들어 있는 주에 붙인다.
export function buildHeatmap(daily: Record<string, number>, locale = "ko"): Heatmap {
  const dates = Object.keys(daily).sort();
  if (dates.length === 0) return { weeks: [], monthLabels: [] };
  const cells: HeatCell[] = Array.from({ length: parse(dates[0]!).getUTCDay() }, () => null);
  for (const date of dates) cells.push({ date, count: daily[date] ?? 0 });
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: HeatCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const monthLabels: Heatmap["monthLabels"] = [];
  weeks.forEach((week, index) => {
    const marker = index === 0 ? week.find(Boolean) : week.find((cell) => cell && cell.date.endsWith("-01"));
    if (!marker) return;
    const previous = monthLabels.at(-1);
    if (previous && index - previous.week < 3) return; // 라벨이 겹치지 않게 한다.
    monthLabels.push({ week: index, label: locale === "en" ? parse(marker.date).toLocaleDateString("en", { month: "short", timeZone: "UTC" }) : `${Number(marker.date.slice(5, 7))}월` });
  });
  return { weeks, monthLabels };
}
