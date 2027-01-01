"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { useInView } from "./GuideView";
import s from "./GuideNav.module.scss";

type Item = { href: string; title: string; group?: string };
export type ContentsItem = { href: string; title: string; view?: string; except?: string };
type NavEntry =
  | { kind: "item"; item: Item }
  | { kind: "group"; label: string; items: Item[] };

function groupPages(pages: Item[]): NavEntry[] {
  const entries: NavEntry[] = [];
  for (const item of pages) {
    if (!item.group) {
      entries.push({ kind: "item", item });
      continue;
    }
    const prev = entries.at(-1);
    if (prev?.kind === "group" && prev.label === item.group) {
      prev.items.push(item);
    } else {
      entries.push({ kind: "group", label: item.group, items: [item] });
    }
  }
  return entries;
}

export function Chevron() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="m2 4 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function GuideNav({ pages, active }: { pages: Item[]; active: Item }) {
  const { t } = useLocale();
  const entries = groupPages(pages);
  const renderLinks = () =>
    entries.map((entry) => {
      if (entry.kind === "item") {
        const { href, title } = entry.item;
        return (
          <Link key={href} href={href} aria-current={href === active.href ? "page" : undefined}>
            {title}
          </Link>
        );
      }
      const hasActive = entry.items.some((item) => item.href === active.href);
      // 페이지가 바뀔 때만 브라우저가 기억한 접힘 상태를 초기화한다.
      return (
        <details
          key={entry.items[0]!.href + ":" + active.href}
          className={s.group}
          open={hasActive}
          data-active={hasActive ? "" : undefined}
        >
          <summary>
            <span>{entry.label}</span>
            <Chevron />
          </summary>
          <div>
            {entry.items.map(({ href, title }) => (
              <Link key={href} href={href} aria-current={href === active.href ? "page" : undefined}>
                {title}
              </Link>
            ))}
          </div>
        </details>
      );
    });
  const activeLabel = active.group ? `${active.group} · ${active.title}` : active.title;
  return <>
    <nav className={s.side} aria-label={t("가이드")}>
      <b>{t("가이드")}</b>{renderLinks()}
    </nav>
    <details className={s.mobile} onKeyDown={e => {
      if (e.key === "Escape") {
        e.currentTarget.open = false;
        e.currentTarget.querySelector("summary")?.focus();
      }
    }}>
      <summary>
        <span>{t("가이드")}</span>
        <span>/</span>
        <span>{activeLabel}</span>
        <Chevron />
      </summary>
      <nav aria-label={t("가이드")} onClick={e => {
        if (e.target instanceof Element && e.target.closest("a")) {
          e.currentTarget.closest("details")?.removeAttribute("open");
        }
      }}>{renderLinks()}</nav>
    </details>
  </>;
}

export function Contents({ sections: all }: { sections: ContentsItem[] }) {
  const inView = useInView();
  const sections = useMemo(() => all.filter(inView), [all, inView]);
  const { locale } = useLocale();
  const [active, setActive] = useState(0);
  useEffect(() => {
    const headings = sections.map(section => document.getElementById(section.href.slice(1)));
    let anchor = window.location.hash;
    let pinned = false;
    function update() {
      const tops = headings.map(h => h?.getBoundingClientRect().top ?? Infinity);
      const end = window.scrollY > 0 && window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const selected = sections.findIndex(section => section.href === anchor);
      const top = tops[selected];
      if (end && top !== undefined && top >= 0 && top < innerHeight) {
        pinned = true;
        setActive(selected);
        return;
      }
      if (pinned || (!end && top !== undefined && top < 70)) anchor = "";
      pinned = false;
      const last = tops.findLastIndex(y => end ? y < innerHeight : y <= 150);
      setActive(Math.max(0, last));
    }
    function navigate() {
      anchor = window.location.hash;
      update();
    }
    function select(event: MouseEvent) {
      const href = event.target instanceof Element ? event.target.closest("a")?.hash : "";
      if (!href || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (sections.some(section => section.href === href)) {
        anchor = href;
        update();
      }
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("hashchange", navigate);
    document.addEventListener("click", select);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("hashchange", navigate);
      document.removeEventListener("click", select);
    };
  }, [sections]);
  return <nav className={s.contents}>
    <b>{locale === "ko" ? "이 페이지 목차" : "On this page"}</b>
    {sections.map(({ title, href }, i) =>
      <a key={href} aria-current={i===active?"location":undefined} href={href}>{title}</a>)}
  </nav>;
}
