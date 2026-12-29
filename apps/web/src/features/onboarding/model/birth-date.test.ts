import { describe, expect, it } from "vitest";
import { birthDateError } from "./birth-date";

describe("프로필 생년월일 오류", () => {
  it("누락된 항목만 표시한다", () => {
    expect(birthDateError("2000", "", "15")).toEqual({
      message: "생년월일을 모두 입력해 주세요.", year: false, month: true, day: false,
    });
  });

  it.each([["2000", "1", "39"], ["2000", "2", "30"], ["2001", "2", "29"], ["2000", "4", "31"], ["2000", "5", "00"]])(
    "%s년 %s월 %s일은 일 입력만 오류로 표시한다",
    (year, month, day) => {
      expect(birthDateError(year, month, day)).toEqual({
        message: "올바른 날짜를 입력해 주세요.", year: false, month: false, day: true,
      });
    },
  );

  it("윤년의 2월 29일은 허용한다", () => {
    expect(birthDateError("2000", "02", "29")).toBeNull();
  });

  it("만 14세 생일 당일부터 가입할 수 있다", () => {
    const today = new Date(2026, 5, 10);
    expect(birthDateError("2012", "6", "11", today)?.message).toBe("만 14세 이상만 가입할 수 있어요.");
    expect(birthDateError("2012", "6", "10", today)).toBeNull();
  });
});
