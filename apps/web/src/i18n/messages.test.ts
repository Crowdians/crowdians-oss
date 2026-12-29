import { describe, expect, it } from "vitest";
import { translator } from "./messages";

describe("translator", () => {
  it("formats singular and plural English counts accurately", () => {
    const t = translator("en");
    expect(t("저장소 {0}개 선택됨", 1)).toBe("1 repository selected");
    expect(t("저장소 {0}개 선택됨", 3)).toBe("3 repositories selected");
    expect(t("{0}개 백링크", 1)).toBe("1 backlink");
    expect(t("{0}개 백링크", 2)).toBe("2 backlinks");
    expect(t("후보 {0}개 모두 등록", 1)).toBe("Add 1 draft");
    expect(t("후보 {0}개 모두 등록", 4)).toBe("Add all 4 drafts");
    expect(t("약 {0}개 더 저장 가능", 1)).toBe("Space for about 1 more record");
    expect(t("약 {0}개 더 저장 가능", 12)).toBe("Space for about 12 more records");
    expect(t("{0}일 연속", 1)).toBe("1 day");
    expect(t("{0}일 연속", 5)).toBe("5 days");
    expect(t("검토함 · 대기 후보 {0}개", 1)).toBe("Inbox · 1 pending candidate");
    expect(t("검토함 · 대기 후보 {0}개", 3)).toBe("Inbox · 3 pending candidates");
  });

  it("keeps Korean templates with locale-formatted numbers", () => {
    const t = translator("ko");
    expect(t("{0}개 백링크", 1)).toBe("1개 백링크");
    expect(t("약 {0}개 더 저장 가능", 1200)).toBe("약 1,200개 더 저장 가능");
  });
});
