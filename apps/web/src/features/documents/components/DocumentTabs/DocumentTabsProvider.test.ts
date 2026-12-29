import { createElement, useSyncExternalStore } from "react";
import { jsx } from "react/jsx-runtime";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import { clearDocumentWorkspace, createDocumentWorkspace, emptyDraft } from "../../model/document-workspace";
import { DocumentTabsProvider, useDocumentTabs } from "./DocumentTabsProvider";
import { DocumentTabs } from "./DocumentTabs";

vi.mock("react", async importOriginal => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useSyncExternalStore: vi.fn(react.useSyncExternalStore) };
});

const router = vi.hoisted(() => ({ replace: vi.fn(), path: "/documents/a" }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => router.path }));
vi.mock("../../hooks/use-documents", () => ({ usePrefetchDocument: () => vi.fn() }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const tab = { documentId: "a", title: "First" };
beforeEach(() => {
  const values: Record<string, string> = {};
  vi.stubGlobal("localStorage", Object.assign(values, {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; },
  }));
  router.path = "/documents/a";
});
afterEach(() => { vi.unstubAllGlobals(); });

it("hydrates before open and isolates repositories and users", () => {
  localStorage.setItem("crowdians.tabs.u.r", JSON.stringify([tab]));
  const store = createDocumentWorkspace("u");
  expect(store.list("r")).toEqual([tab]);
  expect(store.list("s")).toEqual([]);
  expect(createDocumentWorkspace("v").list("r")).toEqual([]);
});

it.each([403, 404])("prunes inaccessible heads on %i, including unloaded tabs", status => {
  const store = createDocumentWorkspace("u");
  store.open("r", tab);
  const fresh = createDocumentWorkspace("u");
  const error = new AppError(status, "missing", "");
  fresh.prune(["u", "documents", "a", "revision", "old"], error);
  expect(store.list("r")).toEqual([tab]);
  expect(createDocumentWorkspace("u").list("r")).toEqual([tab]);
  fresh.prune(["u", "documents", "a"], error);
  expect(fresh.list("r")).toEqual([]);
  expect(createDocumentWorkspace("u").list("r")).toEqual([]);
});

it("restores the draft after reload and clears only this user's workspace", () => {
  const store = createDocumentWorkspace("u");
  store.setDraft("r", { ...emptyDraft, title: "Draft", markdown: "🙂" });
  store.open("r", tab);
  createDocumentWorkspace("v").open("r", tab);
  expect(createDocumentWorkspace("u").draft("r").markdown).toBe("🙂");
  expect(store.draft("s")).toEqual(emptyDraft);
  clearDocumentWorkspace("u");
  expect(createDocumentWorkspace("u").draft("r")).toEqual(emptyDraft);
  expect(createDocumentWorkspace("u").list("r")).toEqual([]);
  expect(createDocumentWorkspace("v").list("r")).toEqual([tab]);
});

function render(child: React.ReactNode) {
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() },
    jsx(DocumentTabsProvider, { userId: "u", children: child })));
}

it("requests replace and defers removal while a close is guarded", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  let close!: (id: string) => void;
  function Probe() {
    close = useDocumentTabs("r").close;
    return null;
  }
  render(createElement(Probe));
  let pending!: { replace: boolean; beforeLeave: () => void };
  target.addEventListener("crowdians:before-navigate", event => {
    event.preventDefault();
    pending = (event as CustomEvent).detail;
  }, { once: true });
  close("a");
  expect(pending.replace).toBe(true);
  expect(router.replace).not.toHaveBeenCalled();
  close("a");
  expect(router.replace).toHaveBeenCalledWith("/repositories/r");
});

it("renders a single active untitled draft on the server without reading saved titles", () => {
  createDocumentWorkspace("u").open("r", tab);
  router.path = "/repositories/r/documents/new";
  const html = render(createElement(DocumentTabs, { repositoryId: "r" }));
  expect(html).toContain("제목 없음");
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).not.toContain("First");
});

it("defers closing all tabs and clearing the local draft until navigation is approved", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  router.replace.mockClear();
  let api!: ReturnType<typeof useDocumentTabs>;
  function Probe() {
    api = useDocumentTabs("r");
    return null;
  }
  render(createElement(Probe));
  const { workspace } = api;
  workspace.open("r", tab);
  workspace.open("r", { documentId: "b", title: "Second" });
  workspace.open("s", tab);
  workspace.setDraft("r", { ...emptyDraft, title: "Draft" });
  let pending!: { href: string; replace: boolean; beforeLeave: () => void };
  target.addEventListener("crowdians:before-navigate", event => {
    event.preventDefault();
    pending = (event as CustomEvent).detail;
  }, { once: true });
  api.closeAll();
  expect(pending).toMatchObject({ href: "/repositories/r", replace: true });
  expect(router.replace).not.toHaveBeenCalled();
  expect(workspace.list("r")).toHaveLength(2);
  expect(workspace.draft("r").title).toBe("Draft");
  pending.beforeLeave();
  const restored = createDocumentWorkspace("u");
  expect(restored.list("r")).toEqual([]);
  expect(restored.draft("r")).toEqual(emptyDraft);
  expect(restored.list("s")).toEqual([tab]);
  api.closeAll();
  expect(router.replace).toHaveBeenCalledWith("/repositories/r");
});

it("expires persisted drafts seven days after the last edit", () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    createDocumentWorkspace("u").setDraft("r", { ...emptyDraft, title: "Draft" });
    now.mockReturnValue(1000 + 7 * 86400000 - 1);
    expect(createDocumentWorkspace("u").draft("r").title).toBe("Draft");
    now.mockReturnValue(1000 + 7 * 86400000);
    expect(createDocumentWorkspace("u").draft("r")).toBe(emptyDraft);
    expect(localStorage.getItem("crowdians.draft.u.r")).toBeNull();
  } finally {
    now.mockRestore();
  }
});

it("syncs remote tabs, draft edits and dirty closeAll only for the subscribed user", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  const local = createDocumentWorkspace("u");
  const remote = createDocumentWorkspace("u");
  const changed = vi.fn();
  const unsubscribe = local.subscribe(changed);
  const sync = (key: string | null) => target.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea: localStorage }));
  expect(local.list("r")).toEqual([]);
  expect(local.draft("r")).toBe(emptyDraft);
  remote.open("r", tab);
  remote.setDraft("r", { ...emptyDraft, title: "Draft" });
  sync("crowdians.tabs.v.r");
  expect(changed).not.toHaveBeenCalled();
  sync("crowdians.tabs.u.r");
  sync("crowdians.draft.u.r");
  expect(local.list("r")).toEqual([tab]);
  expect(local.draft("r").title).toBe("Draft");
  remote.closeAll("r");
  sync("crowdians.tabs.u.r");
  sync("crowdians.draft.u.r");
  expect(local.list("r")).toEqual([]);
  expect(local.draft("r")).toBe(emptyDraft);
  expect(changed).toHaveBeenCalledTimes(4);
  unsubscribe();
  sync(null);
  expect(changed).toHaveBeenCalledTimes(4);
});

it("keeps an inactive draft in the strip and discards only that draft after confirmation", () => {
  const store = createDocumentWorkspace("u");
  store.open("r", tab);
  store.setDraft("r", { ...emptyDraft, title: "Local draft" });
  let api!: ReturnType<typeof useDocumentTabs>;
  function Probe() {
    api = useDocumentTabs("r");
    return createElement(DocumentTabs, { repositoryId: "r" });
  }
  vi.mocked(useSyncExternalStore).withImplementation((_, snapshot) => snapshot(), () => {
    const html = render(createElement(Probe));
    expect(html).toContain('title="Local draft"');
    expect(html).toContain('title="First" aria-current="page"');
  });
  let discard!: () => void;
  api.closeDraft(confirm => { discard = confirm; });
  expect(api.workspace.draft("r").title).toBe("Local draft");
  discard();
  const restored = createDocumentWorkspace("u");
  expect(restored.draft("r")).toEqual(emptyDraft);
  expect(restored.list("r")).toEqual([tab]);
});

it("shows the created document instead of an untitled draft until the route changes", () => {
  router.path = "/repositories/r/documents/new";
  let api!: ReturnType<typeof useDocumentTabs>;
  function Probe() {
    api = useDocumentTabs("r");
    if (!api.workspace.arriving("r")) {
      const draft = { ...emptyDraft, title: "Created", markdown: "Body" };
      api.workspace.setDraft("r", draft);
      api.workspace.completeCreation("r", draft, "new-id");
    }
    return createElement(DocumentTabs, { repositoryId: "r" });
  }
  vi.mocked(useSyncExternalStore).withImplementation((_, snapshot) => snapshot(), () => {
    const html = render(createElement(Probe));
    expect(html).toContain('title="Created" aria-current="page"');
    expect(html).not.toContain("제목 없음");
  });
});

it("cancels arrival and navigates away when closing the newly created tab or closing all tabs during prefetch", () => {
  router.replace.mockClear();
  router.path = "/repositories/r/documents/new";
  let api!: ReturnType<typeof useDocumentTabs>;
  function Probe() {
    api = useDocumentTabs("r");
    if (!api.workspace.arriving("r")) {
      api.workspace.open("r", tab);
      const draft = { ...emptyDraft, title: "Created", markdown: "Body" };
      api.workspace.setDraft("r", draft);
      api.workspace.completeCreation("r", draft, "new-id");
    }
    return null;
  }
  vi.mocked(useSyncExternalStore).withImplementation((_, snapshot) => snapshot(), () => {
    render(createElement(Probe));
  });
  api.close("new-id");
  expect(api.workspace.arriving("r")).toBeNull();
  expect(api.workspace.list("r")).toEqual([tab]);
  expect(router.replace).toHaveBeenCalledWith("/documents/a");

  router.replace.mockClear();
  const draft2 = { ...emptyDraft, title: "Created 2", markdown: "Body 2" };
  api.workspace.setDraft("r", draft2);
  api.workspace.completeCreation("r", draft2, "new-id-2");
  api.closeAll();
  expect(api.workspace.arriving("r")).toBeNull();
  expect(api.workspace.list("r")).toEqual([]);
  expect(router.replace).toHaveBeenCalledWith("/repositories/r");
});
