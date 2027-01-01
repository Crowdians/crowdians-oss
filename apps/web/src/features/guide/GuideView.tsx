"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import s from "./GuideView.module.scss";

export type ViewTab = { id: string; label: string; icon?: string; method?: string };
type Scope = { view?: string; except?: string };

const ViewContext = createContext<{ view: string; select: (id: string) => void }>({ view: "", select: () => {} });

export function useInView() {
  const { view } = useContext(ViewContext);
  return useCallback((scope: Scope) => scope.view ? scope.view === view : !view || scope.except !== view, [view]);
}

/** 주소의 해시가 가리키는 탭을 고르고, 접힌 항목이면 펼친 뒤 그 위치로 이동한다. */
export function GuideView({ initial = "", anchors, children }: { initial?: string; anchors: Record<string, string>; children: ReactNode }) {
  const [state, setState] = useState({ view: initial, target: "" });
  const current = useRef(initial);

  useEffect(() => {
    function reveal(id: string) {
      const node = id ? document.getElementById(id) : null;
      if (!node) return;
      const view = anchors[id] ?? (node.closest("[hidden]") ? initial : current.current);
      const closed = node instanceof HTMLDetailsElement && !node.open;
      if (view === current.current && !closed) return;
      current.current = view;
      setState({ view, target: id });
    }
    const navigate = () => reveal(location.hash.slice(1));
    function click(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link?.hash || link.pathname !== location.pathname) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      reveal(link.hash.slice(1));
    }
    navigate();
    window.addEventListener("hashchange", navigate);
    document.addEventListener("click", click);
    return () => {
      window.removeEventListener("hashchange", navigate);
      document.removeEventListener("click", click);
    };
  }, [anchors, initial]);

  useEffect(() => {
    const node = state.target ? document.getElementById(state.target) : null;
    if (node instanceof HTMLDetailsElement) node.open = true;
    node?.scrollIntoView();
  }, [state]);

  function select(view: string) {
    current.current = view;
    setState({ view, target: "" });
    history.replaceState(history.state, "", "#" + view);
  }
  return <ViewContext value={{ view: state.view, select }}>{children}</ViewContext>;
}

export function ViewTabs({ tabs, label, cards = false }: { tabs: ViewTab[]; label: string; cards?: boolean }) {
  const { view, select } = useContext(ViewContext);
  const list = useRef<HTMLDivElement>(null);

  function move(event: KeyboardEvent) {
    const index = tabs.findIndex(tab => tab.id === view);
    const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const position = (next + tabs.length) % tabs.length;
    select(tabs[position]!.id);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[position]?.focus();
  }

  return <div ref={list} role="tablist" aria-label={label} className={cards ? s.cards : s.tabs} onKeyDown={move}>
    {tabs.map(tab => {
      const selected = tab.id === view;
      return <button key={tab.id} type="button" role="tab" id={"tab-" + tab.id} aria-controls={"view-" + tab.id}
        aria-selected={selected} tabIndex={selected ? 0 : -1} onClick={() => select(tab.id)}>
        {tab.icon === "folder"
          ? <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h6l2 3h10v11H3z" /></svg>
          : tab.icon && <AgentIcon agent={tab.icon} decorative />}
        <span>{tab.label}{tab.method && <small>{tab.method}</small>}</span>
        {cards && selected && <Checkmark />}
      </button>;
    })}
  </div>;
}

export function ViewPanel({ view, except, className, children }: Scope & { className?: string; children: ReactNode }) {
  const visible = useInView()({ view, except });
  return <div hidden={!visible} className={className}
    {...(view && { role: "tabpanel", id: "view-" + view, "aria-labelledby": "tab-" + view })}>{children}</div>;
}
