import { describe, expect, it } from "vitest";
import { batchNotice, repositoryCounts, singleNotice } from "./registration";
import type { InboxSubmission } from "./types";

const result = {
  registrationId: "batch", repositoryId: "repo", newDocuments: 1, revisions: 0,
  documents: [{ documentId: "doc", repositoryId: "repo" }],
};

describe("registration toast", () => {
  it("links a one-item batch to the document just like a single registration", () => {
    expect(batchNotice([result])).toEqual({ ...singleNotice("doc"), registrationIds: ["batch"] });
    expect(singleNotice("doc")).toEqual({ count: 1, href: "/documents/doc" });
  });
  it("counts revisions and opens the repository in latest-first order", () => {
    expect(batchNotice([{ ...result, revisions: 2 }])).toEqual({
      count: 3, href: "/repositories/repo?panel=documents", recent: ["doc"], registrationIds: ["batch"],
    });
  });
  it("combines filtered submissions from the same repository", () => {
    expect(batchNotice([result, { ...result, registrationId: "next" }])).toEqual({
      count: 2, href: "/repositories/repo?panel=documents", recent: ["doc", "doc"], registrationIds: ["batch", "next"],
    });
  });
  it("uses all documents for mixed repositories in one or multiple requests", () => {
    const mixed = { count: 2, href: "/documents?sort=updated&order=desc" };
    expect(batchNotice([{ ...result, repositoryId: null, newDocuments: 2 }])).toEqual({ ...mixed, registrationIds: ["batch"] });
    expect(batchNotice([result, { ...result, repositoryId: "other" }])).toEqual({ ...mixed, registrationIds: ["batch", "batch"] });
  });
  it("sums the drafts to confirm by repository", () => {
    const submission = (repositoryId: string, candidateCount: number) =>
      ({ repositoryId, repositoryName: "Name " + repositoryId, candidateCount }) as InboxSubmission;
    expect(repositoryCounts([submission("a", 4), submission("b", 2), submission("a", 2)])).toEqual([
      { id: "a", name: "Name a", count: 6 }, { id: "b", name: "Name b", count: 2 },
    ]);
  });
  it("does not announce success before any submission succeeds", () => {
    expect(batchNotice([])).toBeNull();
  });
});
