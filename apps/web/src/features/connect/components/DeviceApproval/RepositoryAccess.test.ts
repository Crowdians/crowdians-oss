import { Children, isValidElement, type HTMLAttributes, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RepositoryAccess } from "./RepositoryAccess";

const hooks = vi.hoisted(() => ({
  index: 0,
  refIndex: 0,
  values: [] as unknown[],
  refs: [] as { current: unknown }[],
  cleanup: undefined as (() => void) | undefined,
  effect: undefined as (() => void | (() => void)) | undefined,
}));

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useId: () => "picker",
  useRef(initial: unknown) {
    const index = hooks.refIndex++;
    if (index >= hooks.refs.length) hooks.refs.push({ current: initial });
    return hooks.refs[index];
  },
  useState(initial: unknown) {
    const index = hooks.index++;
    if (index >= hooks.values.length) hooks.values.push(initial);
    return [hooks.values[index], (value: unknown) => { hooks.values[index] = value; }];
  },
  useEffect(fn: () => void | (() => void)) {
    hooks.effect = fn;
  },
}));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  hooks.cleanup?.();
  hooks.cleanup = undefined;
  hooks.effect = undefined;
  hooks.values = [];
  hooks.refs = [];
  vi.unstubAllGlobals();
});

function picker() {
  let ids: string[] = [];
  const listeners = new Map<string, Set<EventListener>>();
  const doc = {
    getElementById: () => ({ focus: vi.fn() }),
    addEventListener(type: string, fn: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string, target: unknown) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ target } as unknown as Event);
    },
  };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  return {
    doc,
    render() {
      hooks.index = 0;
      hooks.refIndex = 0;
      hooks.effect = undefined;
      const nodes: HTMLAttributes<HTMLElement>[] = [];
      function collect(children: ReactNode) {
        Children.forEach(children, child => {
          if (!isValidElement<HTMLAttributes<HTMLElement>>(child)) return;
          nodes.push(child.props);
          collect(child.props.children);
        });
      }
      collect(RepositoryAccess({
        options: [{ value: "repo", label: "Repository" }], ids, limited: true,
        onLimit: vi.fn(), onChange: next => { ids = next; }, disabled: false,
      }));
      hooks.cleanup?.();
      const runEffect = hooks.effect as (() => void | (() => void)) | undefined;
      hooks.cleanup = runEffect?.() ?? undefined;
      return {
        input: nodes.find(node => node.role === "combobox")!,
        option: nodes.find(node => node.role === "option")!,
        popup: nodes.find(node => node.onMouseDown && node.tabIndex === -1)!,
        fieldRef: hooks.refs[1]!,
        hasAnyBlur: nodes.some(node => node.onBlur !== undefined),
      };
    },
  };
}

it("stays open on inside touch/pointer taps without onBlur and closes on outside pointerdown or focusin", () => {
  const { doc, render } = picker();
  render().input.onClick!({} as never);
  const inside = { kind: "option" };
  const outside = { kind: "outside" };
  const initial = render();
  expect(initial.hasAnyBlur).toBe(false);
  expect(initial.popup.tabIndex).toBe(-1);
  expect(initial.option.tabIndex).toBe(-1);
  initial.fieldRef.current = { contains: (target: unknown) => target === inside };

  for (const selected of [true, false]) {
    doc.dispatch("pointerdown", inside);
    expect(render().input["aria-expanded"]).toBe(true);
    render().option.onClick!({} as never);
    expect(render().option["aria-selected"]).toBe(selected);
    expect(render().input["aria-expanded"]).toBe(true);
  }

  doc.dispatch("pointerdown", outside);
  expect(render().input["aria-expanded"]).toBe(false);

  render().input.onClick!({} as never);
  render();
  expect(render().input["aria-expanded"]).toBe(true);
  doc.dispatch("focusin", outside);
  expect(render().input["aria-expanded"]).toBe(false);
});

it("toggles with Enter and Space and closes with Escape", () => {
  const { render } = picker();
  const press = (key: string) => render().input.onKeyDown!({
    key, nativeEvent: {}, preventDefault: vi.fn(), stopPropagation: vi.fn(),
  } as never);
  press("ArrowDown");
  press("Enter");
  expect(render().option["aria-selected"]).toBe(true);
  press("ArrowUp");
  press(" ");
  expect(render().option["aria-selected"]).toBe(false);
  press("Escape");
  expect(render().input["aria-expanded"]).toBe(false);
});
