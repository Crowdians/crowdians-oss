import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MutationObserver, QueryClient, QueryClientProvider, onlineManager,
  type MutationObserverOptions,
} from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountConsent } from "./AccountConsent";
import type { AccountChoice, ConsentState } from "./api";

const { get, patch, items } = vi.hoisted(() => ({
  get: vi.fn(), patch: vi.fn(),
  items: { change: (_key: "collection" | "transfer", _checked: boolean) => {} },
}));
vi.mock("@/lib/http/client", () => ({ browserClient: { get, patch } }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "member" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko" }) }));
vi.mock("./notice", async importOriginal => ({
  ...await importOriginal<typeof import("./notice")>(), noticeReady: true,
}));

vi.mock("./ConsentItems", async importOriginal => {
  const actual = await importOriginal<typeof import("./ConsentItems")>();
  return { ...actual, ConsentItems(props: Parameters<typeof actual.ConsentItems>[0]) {
    items.change = (key, checked) => props.onChange({ ...props.value, [key]: checked }, key);
    return actual.ConsentItems(props);
  } };
});

// Keep the real mutation state across static renders, including offline pauses.
type Change = Partial<AccountChoice>;
const client = new QueryClient();
const queryKey = ["analytics-consent", "member"];
let observer: MutationObserver<ConsentState, Error, Change> | undefined;
let pending: Promise<unknown>;
vi.mock("@tanstack/react-query", async importOriginal => ({
  ...await importOriginal<typeof import("@tanstack/react-query")>(),
  useMutation(options: MutationObserverOptions<ConsentState, Error, Change>) {
    const current = observer ??= new MutationObserver(client, options);
    return {
      ...current.getCurrentResult(),
      mutate(change: Change) { pending = current.mutate(change).catch(() => {}); },
    };
  },
}));

const both = { collection: true, transfer: true, decided: true };
const none = { collection: false, transfer: false, decided: true };

function render() {
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AccountConsent)));
}

/** 화면에는 shown이 보이고 서버에는 saved가 저장된 상태로 시작한다. */
function open(shown: ConsentState, saved: ConsentState) {
  client.setQueryData(queryKey, shown);
  get.mockResolvedValue({ data: saved });
  patch.mockImplementation(async (_url: string, change: Change) => ({ data: { ...saved, ...change, decided: true } }));
  render();
}

beforeEach(() => {
  observer = undefined;
  get.mockReset();
  patch.mockReset();
});

afterEach(() => {
  onlineManager.setOnline(true);
  client.clear();
});

it("reports offline withdrawal failures and keeps the saved choices until retry succeeds", async () => {
  open(both, both);
  get.mockRejectedValueOnce(new Error("offline"));
  patch.mockRejectedValueOnce(new Error("offline"));
  onlineManager.setOnline(false);
  items.change("transfer", false);
  expect(observer!.getCurrentResult().isPaused).toBe(false);
  expect(render().match(/disabled=""/g)).toHaveLength(2);
  await pending;
  expect(patch).toHaveBeenCalledExactlyOnceWith("/users/me/analytics?notice=v2", { transfer: false });

  const failed = render();
  expect(failed).toContain('role="alert"');
  expect(failed).toContain("동의 설정을 저장하지 못했습니다. 다시 시도해 주세요.");
  expect(failed.match(/checked=""/g)).toHaveLength(2);
  expect(failed).not.toContain("disabled");

  onlineManager.setOnline(true);
  items.change("transfer", false);
  await pending;
  expect(patch).toHaveBeenCalledTimes(2);
  const saved = render();
  expect(saved).not.toContain('role="alert"');
  expect(saved.match(/checked=""/g)).toHaveLength(1);
});

it("does not restore consent withdrawn in another tab when one item is turned off", async () => {
  open(both, none);
  items.change("collection", false);
  await pending;
  expect(patch).toHaveBeenCalledExactlyOnceWith("/users/me/analytics?notice=v2", { collection: false });
  expect(render()).not.toContain("checked");
});

it("turns on only the chosen item when the other was withdrawn in another tab", async () => {
  open({ ...both, transfer: false }, none);
  items.change("transfer", true);
  await pending;
  expect(patch).toHaveBeenCalledExactlyOnceWith("/users/me/analytics?notice=v2", { transfer: true });
  expect(render().match(/checked=""/g)).toHaveLength(1);
  expect(client.getQueryData(queryKey)).toEqual({ collection: false, transfer: true, decided: true });
});

it("shows the saved state when a change fails", async () => {
  open({ ...both, transfer: false }, none);
  patch.mockRejectedValueOnce(new Error("unavailable"));
  items.change("transfer", true);
  await pending;
  const html = render();
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("checked");
});

it("does not report a failure when the change was saved but its response was lost", async () => {
  open(both, { ...both, transfer: false });
  patch.mockRejectedValueOnce(new Error("response lost"));
  items.change("transfer", false);
  await pending;
  const html = render();
  expect(html).not.toContain('role="alert"');
  expect(html.match(/checked=""/g)).toHaveLength(1);
});
