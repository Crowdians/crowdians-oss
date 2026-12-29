"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useDocument } from "@/features/documents/hooks/use-documents";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { useLastRepository } from "@/features/repository/hooks/use-last-repository";
import { useAllSubmissions } from "@/features/review/hooks/use-review";
import { candidateTotal } from "@/features/review/model/filter";
import { searchHref } from "@/features/search/model/search-href";
import { openSettings } from "@/features/settings/components/SettingsDialog/SettingsDialog";
import { Icon } from "@/features/settings/components/SettingsDialog/Icon";
import { useSignOut } from "@/features/settings/use-sign-out";
import styles from "./NavRail.module.scss";

const ITEMS = [
  { href: "/home", label: "홈", icon: "M9 21v-8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v8 M3 10q0-1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6Q21 9 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" },
  { href: "/review", label: "검토함", icon: "M3 13L6 4H18L21 13V20H3Z M3 13H8L10 16H14L16 13H21" },
  { href: "/repositories", label: "저장소", icon: "M7 5a2 2 0 0 1 2-2h2.5q.75 0 1.2.6l.6.8q.45.6 1.2.6H20a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2Z M3 8.27A2 2 0 0 0 2 10v9a2 2 0 0 0 2 2h11a2 2 0 0 0 1.73-1" },
  { href: "/search", label: "검색", icon: "M21 21l-4.34-4.34 M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0" },
  { href: null, label: "새로 만들기", icon: "M5 12h14 M12 5v14" },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/repositories") return pathname.startsWith("/repositories") || pathname.startsWith("/documents");
  return pathname === href || pathname.startsWith(`${href}/`);
}

// 문서 주소에는 저장소 ID가 없어, 화면이 이미 읽는 문서 조회에서 저장소를 가져온다. 읽기 전에는 전체 검색으로 연다.
function DocumentSearchLink({ documentId, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { documentId: string }) {
  const doc = useDocument(documentId, useSearchParams().get("revision"));
  return <Link {...props} href={searchHref(doc.data?.repositoryId)} />;
}

// 60px 사이드 레일(시안 SideRail · MVP): 로고, 주요 메뉴 5개, 하단 아바타.
export function NavRail({ initial, onAction }: { initial: string; onAction?: () => void }) {
  const { t: msg } = useLocale();
  const pathname = usePathname();
  const { repositoryId, documentId } = useParams<{ repositoryId?: string; documentId?: string }>();
  const create = useCreateDialog();
  const pending = useAllSubmissions();
  const last = useLastRepository();
  const inRepository = Boolean(repositoryId || documentId);
  const repositoryLabel = last.name ? msg("저장소 · {0}", last.name) : msg("저장소");
  const [menu, setMenu] = useState(false);
  const profile = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const logout = useSignOut();
  function showSettings(section?: "plan") {
    setMenu(false);
    trigger.current?.focus();
    onAction?.();
    openSettings(section);
  }
  useEffect(() => {
    if (!menu) return;
    function outside(event: PointerEvent) {
      if (!profile.current?.contains(event.target as Node)) setMenu(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);
  return (
    <nav aria-label={msg("주요 메뉴")} className={styles.root}>
      <Link href="/home" className={styles.logo} aria-label={msg("Crowdians 홈")}>
        <Image src="/assets/auth/logo-mark.svg" alt="" width={36} height={36} />
      </Link>
      <ul className={styles.items}>
        {ITEMS.map((item) => {
          const add = item.href === null;
          const active = add ? create.active : isActive(pathname, item.href);
          const count = item.href === "/review" && !pending.isError && pending.data ? candidateTotal(pending.data) : undefined;
          const failed = item.href === "/review" && pending.isError;
          const icon = (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={item.icon} />
            </svg>
          );
          const className = clsx(styles.item, active && styles.active);
          const label = item.href === "/repositories" ? repositoryLabel : count ? msg("검토함 · 대기 후보 {0}개", count)
            : failed ? msg("검토함 · 대기 수 조회 실패") : msg(item.label);
          const tooltip = <span aria-hidden="true" className={styles.tooltip}>{label}</span>;
          return (
            <li key={item.label}>
              {add ? <button type="button" disabled={!initial} aria-label={label} aria-haspopup="dialog" className={className} onClick={() => { onAction?.(); create.open(inRepository ? "document" : "repository"); }}>{icon}{tooltip}</button>
                : item.href === "/repositories" ? (
                  <Link href={last.href} prefetch={false} onNavigate={last.navigate} aria-label={label}
                    aria-current={active ? "page" : undefined} className={className}>
                    {icon}{tooltip}
                  </Link>
                ) : item.href === "/search" && documentId ? (
                  <DocumentSearchLink documentId={documentId} aria-label={label} className={className}>{icon}{tooltip}</DocumentSearchLink>
                ) : <Link href={item.href === "/search" ? searchHref(repositoryId) : item.href} aria-label={label} aria-current={active ? "page" : undefined} className={className}>{icon}
                  {(!!count || failed) && <span aria-hidden="true" className={styles.badge}>{failed ? "!" : count}</span>}{tooltip}
                </Link>}
            </li>
          );
        })}
      </ul>
      {initial && (
        <>
          <div className={styles.profile} ref={profile}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}
            onKeyDown={(e) => { if (e.key === "Escape") { setMenu(false); trigger.current?.focus(); } }}>
            <button type="button" ref={trigger} className={styles.avatar} aria-label={msg("프로필 메뉴")} aria-expanded={menu} onClick={() => setMenu(!menu)}>{initial}</button>
            {menu && <div className={styles.menu}>
              <button type="button" aria-haspopup="dialog" onClick={() => showSettings()}><Icon name="settings" />{msg("환경설정")}</button>
              <button type="button" aria-haspopup="dialog" onClick={() => showSettings("plan")}><Icon name="plan" />{msg("요금제")}</button>
              <hr />
              <button type="button" disabled={logout.isPending} onClick={() => logout.mutate("logout")}><Icon name="logout" />{msg("로그아웃")}</button>
              {logout.isError && <p role="alert">{msg("로그아웃하지 못했어요. 다시 시도해 주세요.")}</p>}
            </div>}
          </div>
        </>
      )}
    </nav>
  );
}
