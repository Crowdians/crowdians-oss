import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { SetupPrompt } from "@/features/landing/SetupPrompt";
import { PromptCopyButton } from "@/features/connect/components/CliSetupPrompt/PromptCopyButton";
import { CopyBlock } from "./CopyBlock";

const ui = vi.hoisted(() => ({
  values: new Map<unknown, unknown>(),
  clicks: [] as Array<() => Promise<void>>,
  manual: vi.fn(),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: () => {}, useRef: () => ({ current: null }), useId: () => "test",
  useState: (initial: unknown) => [
    ui.values.get(initial) ?? initial, (next: unknown) => ui.values.set(initial, next),
  ],
}));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (value: string) => value }) }));
function inspect(node: ReactNode) {
  Children.forEach(node, child => {
    if (!isValidElement<{
      children?: ReactNode;
      onClick?: () => Promise<void>;
      onCopy?: () => void;
    }>(child)) return;
    const { onClick, onCopy, children } = child.props;
    if (onClick) ui.clicks.push(onClick);
    if (child.type === "code" && onCopy) ui.manual.mockImplementation(onCopy);
    inspect(children);
  });
}

function markup(node: ReactNode) {
  inspect(node);
  return renderToStaticMarkup(node);
}

beforeEach(() => {
  ui.values.clear();
  ui.clicks.length = 0;
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", {
    createElement: () => ({ style: {}, select: vi.fn(), remove: vi.fn() }),
    body: { appendChild: vi.fn() }, execCommand: vi.fn(() => false),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

it("shows the command copy error without notifying the caller", async () => {
  const onCopy = vi.fn();
  const render = () => markup(CopyBlock({
    label: "CLI", lines: [{ text: "command", kind: "command" }], onCopy,
  }));
  render();
  await ui.clicks[0]!();
  expect(document.execCommand).toHaveBeenCalledWith("copy");
  expect(render()).toContain("복사에 실패했어요");
  expect(onCopy).not.toHaveBeenCalled();
});

it("shows a short failure on the landing button without the prompt text", async () => {
  const render = () => {
    const action = SetupPrompt({ prompt: "setup command" });
    return markup(action.type(action.props));
  };
  render();
  await ui.clicks[0]!();
  expect(document.execCommand).toHaveBeenCalledWith("copy");
  const failed = render();
  expect(failed).toMatch(/<button[^>]*>.*<span aria-live="polite">복사하지 못했어요<\/span><\/button>/);
  expect(failed).not.toContain("setup command");
});

it("starts connection guidance when the user copies the manual prompt", () => {
  ui.values.set("idle", "manual");
  const onCopy = vi.fn();
  markup(PromptCopyButton({
    label: "Copy", actionLabel: "Copy", prompt: "setup command", onCopy,
  }));
  expect(onCopy).not.toHaveBeenCalled();
  ui.manual();
  expect(onCopy).toHaveBeenCalledOnce();
});
