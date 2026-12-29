import { describe, expect, it } from "vitest";
import { limitInput } from "./limit-input";

describe("글자 수 제한", () => {
  it("12번째 한글의 받침까지 유지한다", () => {
    expect(limitInput("가나다라마바사아자차카한", 12)).toBe("가나다라마바사아자차카한");
  });
  it("붙여넣은 글자는 12자까지만 남긴다", () => {
    expect(limitInput("가나다라마바사아자차카타파하", 12)).toBe("가나다라마바사아자차카타");
  });
  it("이모지를 코드 포인트 단위로 센다", () => {
    expect(limitInput("12345678901😀추가", 12)).toBe("12345678901😀");
  });
  it("중간에 삽입할 때 뒤쪽 글자를 덮어쓰지 않는다", () => {
    expect(limitInput("123가나다45678901", 12, 6)).toBe("123가45678901");
  });
  it.each([50, 300])("저장소 입력을 %i자로 제한한다", (limit) => {
    const value = "가".repeat(limit - 1) + "😀";
    expect(limitInput(value + "초과", limit)).toBe(value);
  });
});
