"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { navigateWithGuard } from "../../model/use-unsaved-guard";
import { adjacentHref } from "../../model/document-tabs";
import { createDocumentWorkspace, emptyDraft, emptyTabs, hasDraftChanges } from "../../model/document-workspace";

type DraftClose = { repo: string; all: boolean } | null;

type State = {
  workspace: ReturnType<typeof createDocumentWorkspace>;
  dirtyId: string | null;
  setDirtyId: (id: string | null) => void;
  closingDraft: DraftClose;
  setClosingDraft: (request: DraftClose) => void;
};
const Context = createContext<State | null>(null);

export function DocumentTabsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const workspace = useMemo(() => createDocumentWorkspace(userId), [userId]);
  const [dirtyId, setDirtyId] = useState<string | null>(null);
  const [closingDraft, setClosingDraft] = useState<DraftClose>(null);
  const client = useQueryClient();
  useEffect(() => client.getQueryCache().subscribe(event => {
    if (event.type === "updated" && event.action.type === "error") {
      workspace.prune(event.query.queryKey, event.action.error);
    }
  }), [client, workspace]);
  return <Context.Provider value={{ workspace, dirtyId, setDirtyId, closingDraft, setClosingDraft }}>{children}</Context.Provider>;
}

function useWorkspace() {
  const state = useContext(Context);
  if (!state) throw new Error("Missing DocumentTabsProvider");
  return state;
}

export function useDocumentTabs(repo: string) {
  const state = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const { workspace } = state;
  const tabs = useSyncExternalStore(workspace.subscribe, () => workspace.list(repo), () => emptyTabs);
  const arriving = useSyncExternalStore(workspace.subscribe, () => workspace.arriving(repo), () => null);
  function close(id: string, deleted = false) {
    const remove = () => workspace.remove(repo, id);
    if (workspace.arriving(repo) === id && pathname === `/repositories/${repo}/documents/new`) {
      const href = adjacentHref(workspace.list(repo), id, repo);
      remove();
      workspace.settleCreation(repo);
      router.replace(href);
      return;
    }
    if (pathname !== "/documents/" + id) return remove();
    const href = adjacentHref(tabs, id, repo);
    if (deleted) {
      remove();
      router.replace(href);
    } else navigateWithGuard(href, url => router.replace(url), remove, true);
  }
  function closeDraft(confirmDiscard: (discard: () => void) => void) {
    if (pathname === `/repositories/${repo}/documents/new`) {
      state.setClosingDraft({ repo, all: false });
      return;
    }
    const discard = () => workspace.setDraft(repo, emptyDraft);
    if (hasDraftChanges(workspace.draft(repo))) confirmDiscard(discard);
    else discard();
  }
  function closeAll() {
    const href = `/repositories/${repo}`;
    if (pathname === href + "/documents/new") {
      if (workspace.arriving(repo)) {
        workspace.closeAll(repo);
        workspace.settleCreation(repo);
        router.replace(href);
        return;
      }
      state.setClosingDraft({ repo, all: true });
      return;
    }
    navigateWithGuard(href, url => router.replace(url), () => workspace.closeAll(repo), true);
  }
  return { ...state, tabs, arriving, close, closeDraft, closeAll, open: workspace.open, rename: workspace.rename };
}

export function useLocalDraft(repo: string) {
  const { workspace } = useWorkspace();
  const draft = useSyncExternalStore(workspace.subscribe, () => workspace.draft(repo), () => emptyDraft);
  return { draft, setDraft: (value: Parameters<typeof workspace.setDraft>[1]) => workspace.setDraft(repo, value) };
}
