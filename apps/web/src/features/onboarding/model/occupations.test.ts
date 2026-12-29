import { describe, expect, it } from "vitest";
import { occupationDisabled, toggleOccupation } from "./options";

describe("현재 하는 일", () => {
  const selected = ["design", "planning", "founder"];

  it("마지막 선택을 해제해도 빈 목록을 유지한다", () => {
    const empty = toggleOccupation(["design"], "design");
    expect(empty).toEqual([]);
    expect(occupationDisabled(empty, "design")).toBe(false);
  });

  it("3개를 고른 뒤 다른 항목은 추가할 수 없다", () => {
    expect(occupationDisabled(selected, "student")).toBe(true);
    expect(toggleOccupation(selected, "student")).toEqual(selected);
  });

  it("선택한 항목은 해제하고 다른 항목으로 바꿀 수 있다", () => {
    expect(occupationDisabled(selected, "design")).toBe(false);
    const two = toggleOccupation(selected, "design");
    expect(occupationDisabled(two, "student")).toBe(false);
    expect(toggleOccupation(two, "student")).toEqual(["planning", "founder", "student"]);
  });

  it("기존 4개 이상 선택값은 자동 삭제하지 않는다", () => {
    const previous = [...selected, "student", "other"];
    expect(toggleOccupation(previous, "marketing")).toEqual(previous);
    expect(toggleOccupation(previous, "other")).toEqual([...selected, "student"]);
  });
});
