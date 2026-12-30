import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import { ConnectedList } from "./ConnectedList";

vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));
vi.mock("../../hooks/use-connect", () => ({ useRevokeClient: () => ({}) }));
vi.mock("@/features/settings/components/SettingsDialog/SettingsDialog", () => ({ openSettings: vi.fn() }));

it("keeps the CLI summary visible and disconnect inside closed details", () => {
  const html = renderToStaticMarkup(createElement(ConnectedList, {
    title: "CLI", variant: "cli", clients: [{
      id: "cli", name: "CLI", kind: "cli", repositoryScope: "account", repositoryId: null, repositoryIds: [],
      scopes: ["candidates:submit"], renewable: true, createdAt: "2026-01-01", expiresAt: "2027-01-01",
      lastReadAt: null, lastRecordAt: null, readCount: 0,
    }],
  }));
  expect(html).toMatch(/<summary>.*CLI 인증됨.*모든 저장소.*권한 1개.*만료.*상세 보기.*<\/summary>.*후보 제출.*연결 해제.*<\/details>/);
  expect(html).not.toMatch(/<details[^>]* open/);
});
