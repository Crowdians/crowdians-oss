import { expect, it } from "vitest";
import { adjacentHref, updateTabs } from "./document-tabs";

const first = { documentId: "a", title: "First" };
const second = { documentId: "b", title: "Second" };

it("opens documents once and renames in place", () => {
  const list = updateTabs([first], second, true);
  expect(updateTabs(list, first, true)).toBe(list);
  const renamed = { ...first, title: "Updated" };
  expect(updateTabs(list, renamed, false)).toEqual([renamed, second]);
});

it("does not reopen a closed tab after a delayed save", () => {
  expect(updateTabs([second], first, false)).toEqual([second]);
});

it("prefers the right neighbor, then the left, then the repository", () => {
  expect(adjacentHref([first, second], "a", "repo")).toBe("/documents/b");
  expect(adjacentHref([first, second], "b", "repo")).toBe("/documents/a");
  expect(adjacentHref([first], "a", "repo")).toBe("/repositories/repo");
});
