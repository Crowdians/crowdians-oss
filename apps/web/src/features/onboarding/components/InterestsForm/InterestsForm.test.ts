import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import OnboardingInterestsPage from "@/app/(onboarding)/onboarding/interests/page";
import { LocaleProvider } from "@/i18n/LocaleProvider";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));

it("renders OnboardingInterestsPage inside SessionProvider without throwing", () => {
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    createElement(LocaleProvider, {
      initial: "ko",
      children: createElement(QueryClientProvider, { client }, createElement(OnboardingInterestsPage)),
    }),
  );
  expect(html).toContain("/onboarding/profile");
  expect(html).toContain("/onboarding/repository");
});
