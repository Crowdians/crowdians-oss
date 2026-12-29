import { describe, expect, it } from "vitest";
import { photoCrop } from "./photo-crop";

describe("프로필 사진 중앙 자르기", () => {
  it("가로 사진은 좌우를 균등하게 자른다", () => {
    expect(photoCrop(800, 600)).toEqual({ x: 100, y: 0, size: 600 });
  });
  it("세로 사진은 위아래를 균등하게 자른다", () => {
    expect(photoCrop(600, 901)).toEqual({ x: 0, y: 150.5, size: 600 });
  });
  it("정사각형 사진은 전체를 사용한다", () => {
    expect(photoCrop(512, 512)).toEqual({ x: 0, y: 0, size: 512 });
  });
});
