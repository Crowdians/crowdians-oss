import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Preview, SearchLinks } from "./SearchLinks";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/features/documents/hooks/use-documents", () => ({ useDocument: get }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

it("loads only on expansion and shows three accessible links for the selected revision", () => {
  const props = { documentId: "source", revisionId: "old", includeRevisions: true };
  renderToStaticMarkup(createElement(SearchLinks, { ...props, linkCount: 4 }));
  expect(get).not.toHaveBeenCalled();
  get.mockReturnValue({ data: { links: [
    { kind: "missing", title: "Hidden" },
    ...["A", "B", "C", "D"].map(title => ({ title, kind: "registered", targetDocumentId: title, targetRevisionId: "pin" })),
  ] } });
  const html = renderToStaticMarkup(createElement(Preview, props));
  expect(get).toHaveBeenCalledWith("source", "old");
  expect(html).toContain("/documents/C?revision=pin");
  expect(html).toContain("/documents/source?revision=old");
  expect(html).not.toMatch(/Hidden|documents\/D/);
  const current = renderToStaticMarkup(createElement(Preview, { ...props, includeRevisions: false }));
  expect(current).toContain('href="/documents/source"');
  expect(current).not.toContain("/documents/source?revision=");
  expect(current).toContain("/documents/C?revision=pin");
});
