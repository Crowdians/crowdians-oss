import { AppError, isStorageFull } from "@/lib/http/app-error";
import { messages } from "@/constants/messages";
import type { LinkTarget } from "@/features/links/model/types";
import type { DocumentEdit, DocumentType, LinkedDocument } from "./types";

type DocumentText = Pick<DocumentEdit, "title" | "markdown">;

// MarkdownView shows soft breaks with white-space: pre-line, so dirty checks ignore even two trailing spaces.
function normalizeMarkdown(text: string) {
  return text.split(/\r\n?|\n/).map(line => line.trimEnd()).join("\n").replace(/^\n+|\n+$/g, "");
}

export function hasTextChanges(draft: DocumentText, base: DocumentText) {
  return draft.title.trim() !== base.title.trim()
    || (draft.markdown !== base.markdown && normalizeMarkdown(draft.markdown) !== normalizeMarkdown(base.markdown));
}

export const toLinkedDocument = (target: LinkTarget): LinkedDocument => ({
  targetDocumentId: target.documentId, targetRevisionId: target.revisionId || null,
  title: target.title, type: target.type, shortId: target.shortId, kind: "registered",
  revisionNumber: target.revisionNumber, repositoryName: target.repositoryName,
});

export function withDocumentLink(links: LinkedDocument[], link: LinkedDocument) {
  const existing = links.find(item => item.targetDocumentId === link.targetDocumentId);
  if (!existing) return [...links, link];
  if (existing.kind === link.kind && existing.targetRevisionId === link.targetRevisionId) return links;
  return links.map(item => item === existing ? link : item);
}

// 자동완성은 본문에 제목만 다시 넣는다. 기존 연결의 순서나 고정한 수정본을 바꾸지 않는다.
export function withWikiLink(links: LinkedDocument[], target: LinkTarget) {
  if (links.some(link => link.targetDocumentId === target.documentId && link.kind === "registered")) return links;
  return withDocumentLink(links, toLinkedDocument(target));
}

// 대상을 찾을 수 없는 링크(missing)는 저장 요청에서 뺀다. 그대로 보내면 서버가 404로 거절한다.
export const toEditLinks = (links: LinkedDocument[]) =>
  links.filter((l) => l.kind !== "missing").map((l) => ({ targetDocumentId: l.targetDocumentId, targetRevisionId: l.targetRevisionId }));

export const buildEdit = (input: { title: string; markdown: string; type: DocumentType; links: LinkedDocument[] }): DocumentEdit => ({
  title: input.title.trim(),
  markdown: input.markdown,
  type: input.type,
  links: toEditLinks(input.links),
});

// 기존 링크가 입력 한도를 넘을 수 있다. 변경이 없으면 상속하고, 모두 지웠을 때는 빈 목록을 보낸다.
export function changedLinks(links: LinkedDocument[], base: LinkedDocument[]) {
  if (links === base || (links.length === base.length && links.every((link, index) =>
    link.targetDocumentId === base[index]?.targetDocumentId && link.targetRevisionId === base[index]?.targetRevisionId
  ))) return undefined;
  return toEditLinks(links);
}

export function describeDeleteError(error: unknown) {
  if (error instanceof AppError) {
    if (error.status === 412 || error.status === 409) return "다른 수정본이 저장됐어요. 새로고침한 뒤 최신 내용을 확인하고 다시 삭제해 주세요.";
    if (error.status === 428) return "삭제할 수정본을 확인할 수 없어요. 새로고침한 뒤 다시 시도해 주세요.";
    if (error.status === 404) return "이미 삭제됐거나 접근할 수 없는 문서예요. 저장소 설정에서 삭제된 문서를 확인해 주세요.";
    if (error.status === 403 || error.status === 401) return "삭제 권한이나 로그인 상태를 확인해 주세요.";
    if (!error.status) return "서버 응답을 받지 못했어요. 연결을 확인한 뒤 저장소에서 삭제 여부를 확인해 주세요.";
  }
  return "문서를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요";
}

export function describeSaveError(error: unknown) {
  if (isStorageFull(error)) return messages.usage.storageFull;
  if (error instanceof AppError && (error.status === 412 || error.status === 428 || error.status === 409)) return messages.document.conflict;
  if (error instanceof AppError && error.status === 404) return messages.document.linkMissing;
  return messages.document.saveFailed;
}
