import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { PromptCopyButton } from "./PromptCopyButton";

const state = vi.hoisted(() => ({ status: "idle", click: async () => {} }));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useState: () => [state.status, (value: string) => { state.status = value; }],
}));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (text: string) => text }) }));
vi.mock("@/components/ui/Button/Button", () => ({
  Button: ({ onClick }: { onClick: () => Promise<void> }) => {
    state.click = onClick;
    return null;
  },
}));

afterEach(() => {
  state.status = "idle";
  vi.unstubAllGlobals();
});

it.each([true, false])("uses selection after clipboard rejection and reports fallback success=%s", async success => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  const field = { style: {}, value: "", select: vi.fn(), remove: vi.fn() };
  const execCommand = vi.fn(() => success);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  class Trigger { focus = vi.fn(); }
  const activeElement = new Trigger();
  vi.stubGlobal("HTMLElement", Trigger);
  vi.stubGlobal("document", {
    activeElement, createElement: () => field, body: { appendChild: vi.fn() }, execCommand,
  });
  const onCopy = vi.fn();
  const render = () => renderToStaticMarkup(
    createElement(PromptCopyButton, { label: "Copy", actionLabel: "Copy", prompt: "setup command", onCopy }),
  );
  render();
  await state.click();
  expect(writeText).toHaveBeenCalledWith("setup command");
  expect(field.value).toBe("setup command");
  expect(field.select).toHaveBeenCalledOnce();
  expect(execCommand).toHaveBeenCalledWith("copy");
  expect(activeElement.focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(field.remove).toHaveBeenCalledOnce();
  expect(onCopy).toHaveBeenCalledTimes(success ? 1 : 0);
  expect(state.status).toBe(success ? "copied" : "manual");
  if (!success) {
    const html = render();
    expect(html).toContain("브라우저에서 자동 복사를 차단했어요");
    expect(html).toContain("setup command");
  }
});
