import type { Home } from "./types";

type Capacity = Pick<Home["storage"], "usedBytes" | "limitBytes" | "recordEstimateBytes">;

export function storageUsage({ usedBytes, limitBytes, recordEstimateBytes }: Capacity) {
  const hundredths = Math.floor(usedBytes * 10_000 / limitBytes);
  return {
    percent: usedBytes > 0 && hundredths === 0 ? null : hundredths / 100,
    remaining: Math.floor(Math.max(0, limitBytes - usedBytes) / recordEstimateBytes),
  };
}
