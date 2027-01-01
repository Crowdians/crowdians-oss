import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GuideView, ViewPanel, ViewTabs } from "./GuideView";

vi.mock("@/components/ui/AgentIcon/AgentIcon", () => ({ AgentIcon: () => null }));
const anchors = { one: "one", two: "two" };

it("opens the tab or closed section that the address points to", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const url = location.href;
  const visible = () => [...container.querySelectorAll("[role=tabpanel]:not([hidden])")].map(node => node.id);
  try {
    history.replaceState(history.state, "", "#two");
    root.render(<GuideView initial="one" anchors={anchors}>
      <ViewTabs label="Apps" tabs={[{ id: "one", label: "One" }, { id: "two", label: "Two" }]} />
      <ViewPanel view="one"><h2 id="one">One</h2></ViewPanel>
      <ViewPanel view="two"><h2 id="two">Two</h2></ViewPanel>
      <ViewPanel except="two"><h2 id="shared">Shared</h2></ViewPanel>
      <details id="more"><summary>More</summary>Text</details>
      <a href="#more">Open more</a><a href="#shared">Shared link</a>
    </GuideView>);
    await vi.waitFor(() => expect(visible()).toEqual(["view-two"]));
    container.querySelector<HTMLElement>('a[href="#more"]')!.click();
    await vi.waitFor(() => expect(container.querySelector("details")!.open).toBe(true));
    expect(visible()).toEqual(["view-two"]);
    container.querySelector<HTMLElement>('a[href="#shared"]')!.click();
    await vi.waitFor(() => expect(visible()).toEqual(["view-one"]));
    const tab = container.querySelector<HTMLElement>("#tab-one")!;
    tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await vi.waitFor(() => expect(visible()).toEqual(["view-two"]));
    expect(document.activeElement?.id).toBe("tab-two");
    expect(location.hash).toBe("#two");
  } finally {
    history.replaceState(history.state, "", url);
    root.unmount();
    container.remove();
  }
});
