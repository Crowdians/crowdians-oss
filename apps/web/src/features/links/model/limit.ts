import type { CandidateLink } from "@/features/inbox/model/types";

export const documentLinkLimit = 100;

export function canReference(links: CandidateLink[], documentId: string) {
  return links.length < documentLinkLimit || links.some(link => link.targetDocumentId === documentId);
}

// Call only after the user has approved keeping the first 100 links.
export function limitedLinks<T extends Pick<CandidateLink, "kind">>(links: T[]) {
  if (links.length <= documentLinkLimit) return links;
  const active = links.filter(link => link.kind !== "missing");
  return [...active, ...links.filter(link => link.kind === "missing")].slice(0, documentLinkLimit);
}
