import { describe, expect, it } from "vitest";
import { interestChoices } from "./interests";
import { SUGGESTED_INTERESTS } from "./options";

const choices = (query: string, selected: string[] = []) =>
  interestChoices(selected, SUGGESTED_INTERESTS, query, "ko").options;

describe("관심사 통합 검색", () => {
  it("선택한 추천 항목은 제외하고 검색어가 비어 있으면 직접 추가를 숨긴다", () => {
    const result = choices(" ", ["ai"]);
    expect(result).toHaveLength(SUGGESTED_INTERESTS.length - 1);
    expect(result.some((item) => item.custom || item.value === "ai")).toBe(false);
  });
  it("일치하는 추천 뒤에 직접 입력을 표시한다", () => {
    expect(choices(" 창 ")).toEqual([
      { value: "startup", custom: false },
      { value: "creation", custom: false },
      { value: "창", custom: true },
    ]);
  });
  it("정확한 추천 명칭은 코드로 저장하고 대소문자와 양쪽 공백을 무시한다", () => {
    expect(choices(" SaaS ")).toEqual([{ value: "saas", custom: false }]);
    expect(choices(" ai ", ["ai"])).toEqual([]);
    expect(choices("개발 도구", ["dev_tools"])).toEqual([]);
    expect(choices("design", ["디자인"])).toEqual([]);
  });
  it("직접 입력한 태그도 중복을 방지한다", () => {
    expect(choices(" WebGL ")).toEqual([{ value: "WebGL", custom: true }]);
    expect(choices("webgl", ["WebGL"])).toEqual([]);
  });
  it("영문 검색 결과도 동일한 코드를 사용한다", () => {
    expect(interestChoices([], SUGGESTED_INTERESTS, "developer", "en").options[0]?.value).toBe("dev_tools");
  });
  it("직접 입력은 유니코드 50자까지 허용한다", () => {
    expect(choices("😀".repeat(50))).toHaveLength(1);
    expect(choices("가".repeat(51))).toEqual([]);
  });
});
