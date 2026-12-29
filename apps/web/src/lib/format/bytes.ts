const KB = 1_000;
const MB = 1_000 * KB;
const GB = 1_000 * MB;

export function formatBytes(bytes: number, locale = "ko"): string {
  const [unit, divisor] = bytes >= GB ? ["GB", GB] : bytes >= MB ? ["MB", MB] : ["KB", KB];
  const value = bytes / divisor;
  return `${value.toLocaleString(locale, { maximumFractionDigits: unit === "KB" ? 3 : 2 })} ${unit}`;
}

/** 진행 막대 비율(0~1). 한도가 0이면 0. */
export const ratio = (used: number, limit: number) => (limit > 0 ? Math.min(1, used / limit) : 0);
