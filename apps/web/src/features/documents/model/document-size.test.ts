import { expect, it } from "vitest";
import { documentSize } from "./document-size";

it("counts UTF-8 bytes including multibyte characters", () => {
  expect(documentSize("")).toBe("0 B");
  expect(documentSize("🙂".repeat(256))).toBe("1.0 KB");
  expect(documentSize("문서🙂")).toBe("10 B");
});

it("switches to kilobytes at 1024 bytes and rounds to tenths", () => {
  expect(documentSize("x".repeat(1023))).toBe("1023 B");
  expect(documentSize("x".repeat(1024))).toBe("1.0 KB");
  expect(documentSize("한".repeat(480))).toBe("1.4 KB");
});
