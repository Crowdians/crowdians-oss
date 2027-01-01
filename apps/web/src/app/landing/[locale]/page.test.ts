import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Page, { generateMetadata } from "./page";

vi.mock("@/features/landing/Landing", () => ({ Landing: () => null, description: [] }));

it.each(["ko", "en"] as const)("publishes the %s landing metadata and free beta offer", async locale => {
  const props = { params: Promise.resolve({ locale }) };
  const metadata = await generateMetadata(props);
  expect(metadata.alternates?.languages?.["x-default"]).toBe("/landing/en");
  expect(metadata.title).toMatch(/CLI.*MCP \| Crowdians$/);
  expect(metadata.description).toMatch(/CLI.*MCP/);
  const html = renderToStaticMarkup(await Page(props));
  const json = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)![1]!;
  const graph = JSON.parse(json)["@graph"];
  expect(graph).toContainEqual(expect.objectContaining({
    "@type": "Organization", logo: new URL(metadata.metadataBase!).origin + "/apple-icon.png",
  }));
  expect(json).not.toContain("sameAs");
  expect(graph).toContainEqual(expect.objectContaining({
    "@type": "SoftwareApplication",
    offers: { "@type": "Offer", price: "0", priceCurrency: locale === "ko" ? "KRW" : "USD" },
  }));
});
