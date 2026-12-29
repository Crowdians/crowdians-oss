import { expect, it } from "vitest";
import { searchHref } from "./search-href";

it("저장소 안에서는 현재 저장소로, 밖에서는 전체로 검색을 연다", () => {
  expect(searchHref("repo-1")).toBe("/search?repository_id=repo-1");
  expect(searchHref()).toBe("/search");
});
