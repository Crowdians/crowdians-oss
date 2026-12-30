import type { Authorship } from "@/lib/authorship";
import type { DocumentType } from "@/features/home/model/types";

export type TimelineEventKind = "registered" | "edited" | "linked" | "batch";
export type TimelineEvent = {
  eventId: string; event: TimelineEventKind; date: string; occurredAt: string;
  revisionId: string; revisionNumber: number;
};
export type AddedLink = { documentId: string; title: string; type: DocumentType };
export type BatchInfo = { documents: (AddedLink & { revisionId: string; isNew: boolean })[]; registrationId: string; candidateCount: number; submissionCount: number; newDocuments: number; revisions: number };
export type TimelineItem = Authorship & TimelineEvent & {
  documentId: string; title: string; type: DocumentType;
  shortId: string; shortRevisionId: string;
  addedLinks: AddedLink[]; batch: BatchInfo | null;
};
export type TimelineFilters = { event: TimelineEventKind | ""; type: DocumentType | "" };
export type TimelinePage = { items: TimelineItem[]; nextCursor: string | null; counts30d: Record<string, number>; agents30d: Record<string, number> };
