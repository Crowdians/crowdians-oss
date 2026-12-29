import { describe, expect, it } from "vitest";
import { photoErrors, validatePhoto } from "./profile-photo";

describe("프로필 사진 파일 검사", () => {
  const max = 5 * 1024 * 1024;
  it.each(["image/jpeg", "image/png", "image/webp"])("%s는 5MB까지 허용한다", (type) => {
    expect(validatePhoto({ type, size: max })).toBeNull();
  });
  it("용량 초과와 미지원 형식을 구분한다", () => {
    expect(validatePhoto({ type: "image/png", size: max + 1 })).toBe(photoErrors.size);
    expect(validatePhoto({ type: "image/gif", size: 1024 })).toBe(photoErrors.format);
  });
});
