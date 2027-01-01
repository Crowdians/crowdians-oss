import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Contents } from "./GuideNav";

vi.mock("@/components/ui/AgentIcon/AgentIcon", () => ({ AgentIcon: () => null }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "en" }) }));
vi.mock("next/link", () => ({ default: () => null }));

it("keeps an explicitly chosen bottom anchor until the reader scrolls away", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const url = location.href;
  const sections = ["first", "middle", "last"].map(title => ({ title, href: "#" + title }));
  const active = () => container.querySelector('[aria-current="location"]')?.textContent;
  try {
    root.render(<>
      <Contents sections={sections} />
      <h2 id="first" style={{ height: "150vh" }}>First</h2>
      <h2 id="middle">Middle</h2>
      <h2 id="last">Last</h2>
    </>);
    await vi.waitFor(() => expect(active()).toBe("first"));
    window.scrollTo(0, document.documentElement.scrollHeight);
    await vi.waitFor(() => expect(active()).toBe("last"));
    container.querySelector<HTMLAnchorElement>('a[href="#middle"]')!.click();
    await vi.waitFor(() => expect(active()).toBe("middle"));
    window.scrollTo(0, 0);
    await vi.waitFor(() => expect(active()).toBe("first"));
    window.scrollTo(0, document.documentElement.scrollHeight);
    await vi.waitFor(() => expect(active()).toBe("last"));
  } finally {
    history.replaceState(history.state, "", url);
    root.unmount();
    container.remove();
  }
});
