import { expect, it } from "vitest";
import { storageUsage } from "./storage-usage";

it.each([
  [0, 0, 5000],
  [1, null, 4999],
  [10, 0.01, 4999],
  [1250, 1.25, 4937],
  [99996, 99.99, 0],
  [120000, 120, 0],
])("%i바이트의 사용률을 내림하고 남은 기록 수를 계산한다", (usedBytes, percent, remaining) => {
  expect(storageUsage({ usedBytes, limitBytes: 100_000, recordEstimateBytes: 20 }))
    .toEqual({ percent, remaining });
});
