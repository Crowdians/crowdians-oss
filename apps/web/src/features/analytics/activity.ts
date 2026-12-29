import type { MouseEvent } from "react";

export type PlanOrigin = "home" | "settings";
export type Feedback = "more_documents" | "full_history" | "history_search" | "restore" | "storage" |
  "free_enough" | "local_enough" | "price" | "not_yet";

type DocumentOrigin = "search" | "graph" | "timeline" | "backlink" | "link" | "history" | "other";
type Age = "under_7d" | "7_29d" | "30d_plus";
type Depth = "latest" | "previous_1_3" | "previous_4_plus" | "unknown";

export type ScreenEvent = "document_viewed" | "search_performed" | "graph_viewed" | "timeline_viewed" | "plan_viewed" | "plan_feedback";
export type ScreenFields = {
  saved_age?: Age; registered_age?: Age; document_age?: Age; origin?: DocumentOrigin | PlanOrigin;
  notice_state?: "available" | "subscribed";
  depth?: Depth; scope?: "latest" | "history"; answer?: Feedback;
};

export function ageBand(when: string | undefined, now = Date.now()): Age | undefined {
  if (!when) return;
  const age = (now - Date.parse(when)) / 86_400_000;
  if (!Number.isFinite(age) || age < 0) return;
  return age < 7 ? "under_7d" : age < 30 ? "7_29d" : "30d_plus";
}

export function revisionDepth(position?: number): Depth {
  if (position == null || position < 0) return "unknown";
  if (!position) return "latest";
  return position <= 3 ? "previous_1_3" : "previous_4_plus";
}

// Only an explicit same-tab navigation followed by a successful view is attributed.
// Never serialize the URL, search term, repository or document identifier.
let pending: { target: string; origin: DocumentOrigin; until: number } | undefined;
export function fromDocumentLink(origin: DocumentOrigin) {
  return (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const a = event.target instanceof Element ? event.target.closest("a") : null;
    if (!a || a.target === "_blank" || a.origin !== location.origin) return;
    const id = /^\/documents\/([^/]+)$/.exec(a.pathname)?.[1];
    if (id) pending = { target: id, origin, until: Date.now() + 30_000 };
  };
}

export function consumeOrigin(key: string): DocumentOrigin {
  const match = pending;
  pending = undefined;
  return match && match.target === key.split("/")[0] && match.until >= Date.now() ? match.origin : "other";
}
