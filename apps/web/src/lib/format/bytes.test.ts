import { describe, expect, it } from "vitest";
import { formatBytes } from "@/lib/format/bytes";

describe.each(["ko", "en"])("formatBytes (%s)", (locale) => {
  it.each([
    [0, "0 KB"],
    [1, "0.001 KB"],
    [999, "0.999 KB"],
    [1000, "1 KB"],
    [999_999, "999.999 KB"],
    [1_000_000, "1 MB"],
    [12_340_000, "12.34 MB"],
    [100_000_000, "100 MB"],
    [999_999_999, "1,000 MB"],
    [1_000_000_000, "1 GB"],
    [1_236_000_000, "1.24 GB"],
    [5_000_000_000, "5 GB"],
  ] as const)("%i바이트를 %s로 표시한다", (bytes, expected) => {
    expect(formatBytes(bytes, locale)).toBe(expected);
  });
});
