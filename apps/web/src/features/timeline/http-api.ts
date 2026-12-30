import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { browserClient } from "@/lib/http/client";
import type { DocumentType } from "@/features/home/model/types";
import type { TimelineApi } from "./api";
import type { TimelineEvent, TimelineEventKind } from "./model/types";

export type TimelineEventDto = {
  event_id: string; event: TimelineEventKind; date: string;
  revision_id: string; revision_number: number; saved_at: string; registered_at: string;
};

export function readTimelineEvent(item: TimelineEventDto): TimelineEvent {
  return {
    eventId: item.event_id, event: item.event, date: item.date,
    revisionId: item.revision_id, revisionNumber: item.revision_number,
    occurredAt: item.event === "batch" ? item.registered_at : item.saved_at,
  };
}

type Dto = {
  items: (AuthorDto & TimelineEventDto & {
    document_id: string; title: string; type: DocumentType; short_id: string; short_revision_id: string;
    added_links?: { document_id: string; title: string; type: DocumentType }[];
    batch?: { documents?: { document_id: string; revision_id: string; title: string; type: DocumentType; is_new: boolean }[]; registration_id: string; candidate_count: number; submission_count: number; new_documents: number; revisions: number } | null;
  })[];
  next_cursor: string | null; counts_30d: Record<string, number>; agents_30d: Record<string, number>;
};

export function createTimelineApi(): TimelineApi {
  return {
    async list(repositoryId, { event, type }, cursor) {
      const { data } = await browserClient.get<Dto>(`/repositories/${repositoryId}/timeline`, { params: { event: event || undefined, type: type || undefined, cursor, limit: 30 } });
      return {
        nextCursor: data.next_cursor, counts30d: data.counts_30d, agents30d: data.agents_30d,
        items: data.items.map((i) => ({
          ...readTimelineEvent(i), ...readAuthor(i),
          documentId: i.document_id, title: i.title, type: i.type, shortId: i.short_id, shortRevisionId: i.short_revision_id,
          addedLinks: (i.added_links ?? []).map((l) => ({ documentId: l.document_id, title: l.title, type: l.type })),
          batch: i.batch ? {
            documents: (i.batch.documents ?? []).map(d => ({
              documentId: d.document_id, revisionId: d.revision_id, title: d.title, type: d.type, isNew: d.is_new,
            })),
            registrationId: i.batch.registration_id, candidateCount: i.batch.candidate_count, submissionCount: i.batch.submission_count, newDocuments: i.batch.new_documents, revisions: i.batch.revisions } : null,
        })),
      };
    },
    async undoBatch(registrationId) {
      await browserClient.post(`/registrations/${registrationId}/undo`);
    },
  };
}
