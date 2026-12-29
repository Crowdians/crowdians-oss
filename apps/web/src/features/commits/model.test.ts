import { describe, expect, it } from "vitest";
import { addError, commitPatch, commitUrl, parseCommit, sameCommits, toCommit, validRepository } from "./model";

const id = "a".repeat(40);
const root = "https://github.com/team/repo";
const item = toCommit({ commit_id: id, github_repository_url: root });

describe("commit links", () => {
  it("distinguishes inheritance, clearing and replacement", () => {
    expect(commitPatch()).toEqual({});
    expect(commitPatch([])).toEqual({ commits: [] });
    expect(commitPatch([item])).toEqual({ commits: [{ commit_id: id, github_repository_url: root }] });
    expect(commitPatch([toCommit({ commit_id: id })])).toEqual({ commits: [{ commit_id: id }] });
    expect(commitPatch([{ ...item, title: "Fix" }])).toEqual({ commits: [{ commit_id: id, title: "Fix", github_repository_url: root }] });
  });
  it.each([
    [id, undefined], [` ${id.toUpperCase()}\n`, undefined], ["b".repeat(64), undefined],
    [`${root}/commit/${id}`, root], [`github.com/team/repo/commit/${id}`, root],
    [`${root}/commit/${id}?diff=split#diff-1`, root], [`${root}/commit/${id}.patch`, root],
    [`${root}/pull/12/commits/${id}`, root],
  ])("reads a commit from %s", (text, url) => {
    const commit = parseCommit(text);
    expect(commit).toMatchObject({ commitId: text.includes("b".repeat(64)) ? "b".repeat(64) : id, title: null });
    expect(commit?.githubRepositoryUrl).toBe(url);
  });
  it.each(["", "abc", id + "1", "x".repeat(64), root, `${root}/commit/${id.slice(0, 7)}`, `${root}/tree/${id}`,
    `${root}.git/commit/${id}`, `https://github.com.example/team/repo/commit/${id}`, `https://example.com/?u=${root}/commit/${id}`,
  ])("does not read a commit from %j", (text) => {
    expect(parseCommit(text)).toBeUndefined();
    expect(addError(parseCommit(text), [])).toContain("전체 커밋 ID");
  });
  it("rejects duplicates and commits over the limit", () => {
    const other = toCommit({ commit_id: "b".repeat(64) });
    expect(addError(item, [item])).toContain("이미 연결한");
    expect(addError(other, [item])).toBeUndefined();
    expect(addError(other, Array(20).fill(item))).toContain("최대 20개");
  });
  it("uses a GitHub root and full hash for external links", () => {
    expect(commitUrl(item)).toBe(root + "/commit/" + id);
    expect(commitUrl(toCommit({ commit_id: id }))).toBeUndefined();
    expect(sameCommits([item], [toCommit({ commit_id: id })])).toBe(false);
    expect(validRepository("https://github.com/a-1/b_c.2")).toBe(true);
  });
  it.each([root + ".git", root + "/", root + "?q=1", "https://github.com/a/..", "https://github.com/./a",
    "https://github.com.example/team/repo", "http://github.com/team/repo"])("rejects %s", (url) => {
    expect(commitUrl({ ...item, githubRepositoryUrl: url })).toBeUndefined();
  });
});
