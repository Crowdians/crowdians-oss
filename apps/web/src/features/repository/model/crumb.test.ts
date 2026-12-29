import { describe, expect, it } from "vitest";
import { sectionFor } from "./crumb";

describe("저장소 메뉴와 경로 표시", () => {
  it.each([
    ["/repositories/r", "개요"],
    ["/repositories/r/documents", "문서"],
    ["/documents/d", "문서"],
    ["/repositories/r/inbox", "검토함"],
    ["/repositories/r/inbox/s", "검토함"],
    ["/repositories/r/graph", "그래프"],
    ["/repositories/r/timeline", "타임라인"],
    ["/repositories/r/connect", "연결"],
    ["/repositories/r/settings", "저장소 설정"],
  ])("%s 경로에서 %s 메뉴를 선택한다", (path, label) => {
    expect(sectionFor(path).label).toBe(label);
  });
});
