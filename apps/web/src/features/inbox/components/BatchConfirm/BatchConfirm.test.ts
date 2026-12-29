import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { needsBatchConfirmation } from "../../model/registration";
import type { InboxSubmission } from "../../model/types";
import { BatchConfirm } from "./BatchConfirm";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko") }) };
});
vi.mock("@/components/ui/ConfirmDialog/ConfirmDialog", { spy: true });

function submission(id: string, maxPendingLinks: number) {
  return {
    submissionId: id, repositoryId: "repo", repositoryName: "저장소", candidateCount: 1,
    candidates: [{ candidateId: id, title: "제목 " + id, type: "decision", maxPendingLinks }],
  } as InboxSubmission;
}

it("batch link warnings identify only affected candidates and require confirmation before submitting", () => {
  const submissions = [submission("a", 105), submission("b", 100), submission("c", 101)];
  expect(submissions.map(needsBatchConfirmation)).toEqual([true, false, true]);
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const html = renderToStaticMarkup(createElement(BatchConfirm, { open: true, submissions, onConfirm, onCancel }));
  expect(html).toContain("아래 후보 2개는 링크가 줄어들어요.");
  expect(html).toContain("제목 a");
  expect(html).toContain("105개 → 최대 100개");
  expect(html).not.toContain("제목 b");
  expect(html).toContain("제목 c");
  expect(html).toContain("링크를 줄이고 등록");
  const dialog = vi.mocked(ConfirmDialog).mock.lastCall![0];
  dialog.onCancel();
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
  dialog.onConfirm();
  expect(onConfirm).toHaveBeenCalledWith({ a: 105, c: 101 });
});

it("batch link warnings stay hidden at the limit and preserve AI type checks", () => {
  const normal = submission("a", 100);
  const html = renderToStaticMarkup(createElement(BatchConfirm, {
    open: true, submissions: [normal], onConfirm: vi.fn(), onCancel: vi.fn(),
  }));
  expect(html).not.toContain("링크가 줄어드는 후보");
  expect(html).toContain("1개 등록");
  expect(needsBatchConfirmation(normal)).toBe(false);
  expect(needsBatchConfirmation({
    ...normal, candidates: [{ ...normal.candidates[0]!, type: null, suggestion: { type: "decision", uncertain: true } }],
  })).toBe(true);
});
