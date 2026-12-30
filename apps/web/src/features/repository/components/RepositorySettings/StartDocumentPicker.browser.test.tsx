import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import "@/styles/globals.scss";
import { StartDocumentPicker } from "./StartDocumentPicker";

vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (text: string) => text }) }));

it("searches in the field, saves by ID and restores the selection on Escape", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const documents = Array.from({ length: 14 }, (_, i) => ({
    documentId: String(i), title: "Title " + i, type: "decision" as const, agent: "codex",
  }));
  const onChange = vi.fn();
  try {
    root.render(<StartDocumentPicker documents={documents} disabled={false} value="2" onChange={onChange} />);
    const field = page.getByRole("combobox");
    await expect.element(field).toHaveValue("Title 2");
    await field.click();
    const list = container.querySelector("ul")!;
    expect(list.clientHeight).toBeGreaterThanOrEqual(9 * list.children[0]!.clientHeight);
    await field.fill("missing");
    await expect.element(page.getByRole("status")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(field).toHaveValue("Title 2");
    await field.fill("TITLE 12");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("12");
  } finally {
    root.unmount();
    container.remove();
  }
});
