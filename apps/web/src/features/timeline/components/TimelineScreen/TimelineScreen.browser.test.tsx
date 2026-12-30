import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import "@/styles/globals.scss";
import { translator } from "@/i18n/messages";
import { TimelineScreen } from "./TimelineScreen";

vi.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("@/features/analytics/activity", () => ({ fromDocumentLink: () => undefined }));
vi.mock("@/features/analytics/screen", () => ({ useScreenActivity: () => undefined }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("../../hooks/use-timeline", () => ({
  useUndoBatch: () => ({}),
  useTimelinePages: (_id: string, { type }: { type: string }) => ({
    data: { pages: [{ counts30d: {}, agents30d: {}, items: type ? [] : [{
      eventId: "batch", event: "batch", date: "2026-12-01", occurredAt: "2026-12-01T00:00:00Z",
      batch: {
        registrationId: "batch", candidateCount: 5, newDocuments: 3, revisions: 2,
        documents: [{ documentId: "one", revisionId: "rev", isNew: true, type: "decision", title: "Approved" }],
      },
    }] }] },
  }),
}));

it("expands the batch without undoing and resets an empty type filter", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    root.render(<TimelineScreen repositoryId="repo" />);
    const toggle = page.getByRole("button", { name: /추천대로/ });
    await toggle.click();
    await expect.element(page.getByRole("link", { name: "Approved" })).toHaveAttribute("href", "/documents/one?revision=rev");
    await toggle.click();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("combobox").click();
    const list = container.querySelector<HTMLElement>('[role="listbox"]')!;
    expect(list.children).toHaveLength(7);
    expect(list.scrollHeight).toBe(list.clientHeight);
    await page.getByRole("option", { name: "결정" }).click();
    await page.getByRole("button", { name: "필터 초기화" }).click();
    await expect.element(toggle).toBeVisible();
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect.element(page.getByRole("dialog", { name: /문서 5건/ })).toBeVisible();
  } finally {
    root.unmount();
    container.remove();
  }
});
