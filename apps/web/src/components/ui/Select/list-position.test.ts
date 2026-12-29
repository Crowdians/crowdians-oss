import { describe, expect, it } from "vitest";
import { clampListLeft, listPosition } from "./list-position";

describe("Select 포털 위치", () => {
  const anchor = { left: 76, top: 312, bottom: 344, width: 222 };

  it("아래 공간이 충분하면 버튼 너비와 왼쪽 끝을 맞춘다", () => {
    expect(listPosition(anchor, 266, { width: 1440, height: 900 })).toEqual({
      left: "76px", top: "348px", width: "222px", maxHeight: "266px",
    });
  });

  it("아래가 좁으면 버튼 위에 띄운다", () => {
    expect(listPosition(anchor, 266, { width: 390, height: 480 })).toMatchObject({
      top: "42px", maxHeight: "266px",
    });
  });

  it("위아래가 모두 좁으면 넓은 쪽에 맞춰 높이를 제한한다", () => {
    const middle = { ...anchor, top: 148, bottom: 180 };
    expect(listPosition(middle, 266, { width: 550, height: 360 })).toMatchObject({
      top: "184px", maxHeight: "168px",
    });
    expect(listPosition(middle, 266, { width: 550, height: 300 })).toMatchObject({
      top: "8px", maxHeight: "136px",
    });
  });

  it("좁은 화면에서 좌우 여백을 남긴다", () => {
    expect(listPosition(anchor, 266, { width: 280, height: 600 }).left).toBe("50px");
    expect(listPosition(anchor, 266, { width: 200, height: 600 })).toMatchObject({
      left: "8px", width: "184px",
    });
  });
});

it("일반 목록은 실제 목록 너비에 맞춰 양쪽 화면 끝에서 8px을 확보한다", () => {
  expect(clampListLeft(290, 180, 390)).toBe(202);
  expect(clampListLeft(50, 180, 390)).toBe(50);
  expect(clampListLeft(-10, 180, 390)).toBe(8);
});
