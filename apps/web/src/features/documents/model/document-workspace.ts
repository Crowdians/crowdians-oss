import { AppError } from "@/lib/http/app-error";
import { IDLE_COOKIE } from "@/lib/session-idle";
import { updateTabs, type DocumentTab } from "./document-tabs";
import type { DocumentDetail } from "./types";

type Draft = Pick<DocumentDetail, "title" | "markdown" | "type" | "links">;
export const emptyDraft: Draft = { title: "", markdown: "", type: "proposal", links: [] };
export const emptyTabs: DocumentTab[] = [];

export function hasDraftChanges({ title, markdown, type, links }: Draft) {
  return Boolean(title || markdown || type !== emptyDraft.type || links.length);
}

function keys(prefix: string) {
  try { return Object.keys(localStorage).filter(key => key.startsWith(prefix)); }
  catch { return []; }
}

export function clearExpiredDocumentWorkspace(user: string) {
  clearDocumentWorkspace(user, document.cookie.split("; ").includes(`${IDLE_COOKIE}=1`));
}

export function clearDocumentWorkspace(user: string, keepDrafts = false) {
  for (const kind of keepDrafts ? ["tabs"] : ["tabs", "draft"]) {
    for (const key of keys(`crowdians.${kind}.${user}.`)) {
      try { localStorage.removeItem(key); } catch { /* Storage is blocked. */ }
    }
  }
}

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); }
  catch { return null; }
}

export function createDocumentWorkspace(user: string) {
  const draftPrefix = `crowdians.draft.${user}.`;
  const prefix = `crowdians.tabs.${user}.`;
  const tabs = new Map<string, DocumentTab[]>();
  const drafts = new Map<string, Draft>();
  // Documents created from the new-document route whose navigation has not finished yet.
  const arriving = new Map<string, string>();
  const listeners = new Set<() => void>();
  function onStorage({ key, storageArea }: StorageEvent) {
    if (storageArea && storageArea !== localStorage) return;
    if (key === null) {
      tabs.clear();
      drafts.clear();
    } else if (key.startsWith(prefix)) tabs.delete(key.slice(prefix.length));
    else if (key.startsWith(draftPrefix)) drafts.delete(key.slice(draftPrefix.length));
    else return;
    listeners.forEach(listener => listener());
  }
  function write(key: string, value: unknown) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* Retain the in-memory snapshot when storage is unavailable. */ }
    listeners.forEach(listener => listener());
  }
  function list(repo: string) {
    if (!tabs.has(repo)) {
      const saved = read(prefix + repo);
      tabs.set(repo, Array.isArray(saved) ? saved.filter(item =>
        typeof item?.documentId === "string" && typeof item.title === "string") : []);
    }
    return tabs.get(repo)!;
  }
  function update(repo: string, next: DocumentTab[]) {
    if (next === list(repo)) return;
    tabs.set(repo, next);
    write(prefix + repo, next.length ? next : null);
  }
  function remove(repo: string, id: string) {
    const current = list(repo);
    if (current.some(tab => tab.documentId === id)) update(repo, current.filter(tab => tab.documentId !== id));
  }
  function draft(repo: string) {
    if (!drafts.has(repo)) {
      const key = draftPrefix + repo;
      const record = read(key);
      const saved = record?.value;
      const valid = Number.isFinite(record?.updatedAt) && Date.now() - record.updatedAt < 7 * 24 * 60 * 60_000
        && typeof saved?.title === "string" && typeof saved.markdown === "string"
        && ["problem", "question", "evidence", "proposal", "decision", "result"].includes(saved.type)
        && Array.isArray(saved.links) && saved.links.every((link: Draft["links"][number]) => typeof link?.targetDocumentId === "string");
      if (record && !valid) {
        try { localStorage.removeItem(key); } catch { /* Storage is blocked. */ }
      }
      drafts.set(repo, valid ? saved : emptyDraft);
    }
    return drafts.get(repo)!;
  }
  function setDraft(repo: string, value: Draft | ((prev: Draft) => Draft)) {
    const next = typeof value === "function" ? value(draft(repo)) : value;
    drafts.set(repo, next);
    write(draftPrefix + repo, hasDraftChanges(next) ? { value: next, updatedAt: Date.now() } : null);
  }
  function open(repo: string, tab: DocumentTab) {
    update(repo, updateTabs(list(repo), tab, true));
  }
  function completeCreation(repo: string, submitted: Draft, documentId: string) {
    const current = draft(repo);
    const matches = current.title === submitted.title && current.markdown === submitted.markdown
      && current.type === submitted.type && current.links.length === submitted.links.length
      && current.links.every((link, index) => {
        const saved = submitted.links[index]!;
        return (Object.keys(saved) as (keyof typeof saved)[]).every(key => saved[key] === link[key]);
      });
    if (matches) {
      arriving.set(repo, documentId);
      setDraft(repo, emptyDraft);
    }
    open(repo, { documentId, title: submitted.title.trim() });
    return matches;
  }
  return {
    completeCreation,
    subscribe(listener: () => void) {
      if (!listeners.size) window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) window.removeEventListener("storage", onStorage);
      };
    },
    list, remove, draft,
    arriving: (repo: string) => arriving.get(repo) ?? null,
    settleCreation(repo: string) {
      if (arriving.delete(repo)) listeners.forEach(listener => listener());
    },
    closeAll(repo: string) {
      drafts.set(repo, emptyDraft);
      tabs.set(repo, emptyTabs);
      write(prefix + repo, null);
      write(draftPrefix + repo, null);
    },
    open, setDraft,
    rename: (repo: string, tab: DocumentTab) => update(repo, updateTabs(list(repo), tab, false)),
    prune(key: readonly unknown[], error: unknown) {
      const [owner, resource, id] = key;
      if (owner !== user || resource !== "documents" || key.length !== 3 || typeof id !== "string"
        || !(error instanceof AppError) || ![403, 404].includes(error.status)) return;
      const repos = new Set([...tabs.keys(), ...keys(prefix).map(key => key.slice(prefix.length))]);
      for (const repo of repos) remove(repo, id);
    },
  };
}
