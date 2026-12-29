import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { AccountChoice } from "./api";
import { AnalyticsConsent } from "./AnalyticsConsent";

const state = vi.hoisted(() => ({ guest: false, choice: null as string | null, choose: vi.fn(), save: undefined as ((choice: AccountChoice) => void) | undefined }));
// Static rendering skips the effect that confirms the visitor is a guest.
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useState: () => [state.guest, vi.fn()],
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/landing/ko" }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko" }) }));
vi.mock("./notice", async importOriginal => ({ ...await importOriginal<typeof import("./notice")>(), noticeReady: true }));
vi.mock("./visitor", () => ({ captureVisit: vi.fn(), guestPage: () => true, hasSession: () => false, isGuide: () => false }));
vi.mock("./consent", () => ({ chooseAnalytics: state.choose, retryVisitRemoval: vi.fn(), useAnalyticsConsent: () => state.choice }));
vi.mock("./ConsentPrompt", () => ({ ConsentPrompt: ({ onSave }: { onSave: (choice: AccountChoice) => void }) => { state.save = onSave; return "prompt"; } }));

const render = () => renderToStaticMarkup(createElement(AnalyticsConsent));

beforeEach(() => {
  state.guest = true;
  state.choice = null;
  state.save = undefined;
  state.choose.mockReset();
});

it("waits for guest confirmation before prompting", () => {
  state.guest = false;
  expect(render()).toBe("");
});

it.each([
  [true, true, true], [true, false, false], [false, true, false], [false, false, false],
])("stores visit consent only when both items are allowed (%s, %s)", (collection, transfer, allowed) => {
  expect(render()).toBe("prompt");
  state.save!({ collection, transfer });
  expect(state.choose).toHaveBeenCalledExactlyOnceWith(allowed);
});

it.each(["accepted", "declined"])("does not ask again after a visitor has %s", choice => {
  state.choice = choice;
  expect(render()).toBe("");
});
