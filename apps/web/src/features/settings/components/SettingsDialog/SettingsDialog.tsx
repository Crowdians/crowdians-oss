"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useLocale } from "@/i18n/LocaleProvider";
import { Button } from "@/components/ui/Button/Button";
import { useSession } from "@/features/session/SessionProvider";
import { useTheme } from "@/features/theme/ThemeProvider";
import { AccountConsent } from "@/features/analytics/AccountConsent";
import { BrowserOptions } from "@/features/analytics/AnalyticsConsent";
import { loadSettings, saveSettings, type Settings } from "../../api";
import { ProfileFields } from "./ProfileFields";
import { AccountPanel } from "./AccountPanel";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { PlanContent } from "@/features/plans/PlanPreview";
import { UsagePanel } from "./UsagePanel";
import { Icon } from "./Icon";
import styles from "./SettingsDialog.module.scss";

const sections = ["general", "profile", "account", "connections", "usage", "plan", "privacy"] as const;
type Section = typeof sections[number];
function setSettings(section?: Section | "menu") {
  const url = new URL(window.location.href);
  if (section) url.searchParams.set("settings", section);
  else url.searchParams.delete("settings");
  window.history.replaceState(null, "", url);
}

export function openSettings(section?: Section) {
  setSettings(section ?? (window.matchMedia("(max-width: 767px)").matches ? "menu" : "general"));
}

export function SettingsDialog() {
  const value = useSearchParams().get("settings");
  const section = sections.find((item) => item === value);
  if (!section && value !== "menu") return null;
  return <SettingsPanel section={section ?? "general"} detail={value !== "menu"} />;
}

function SettingsPanel({ section, detail }: { section: Section; detail: boolean }) {
  const onClose = () => setSettings();
  const { t } = useLocale();
  const titles = { general: t("일반"), profile: t("프로필"), account: t("계정"), connections: t("연결"), usage: t("사용량"), plan: t("요금제"), privacy: t("개인정보") };
  const dialog = useRef<HTMLDialogElement>(null);
  const selectedMenu = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const { id } = useSession();
  const client = useQueryClient();
  const options = { queryKey: ["settings", id], queryFn: loadSettings, gcTime: 0, staleTime: Infinity };
  const settings = useQuery({ ...options, enabled: section === "profile" || section === "privacy" });
  const save = useMutation({
    mutationFn: ({ initial, next, image }: { initial: Settings; next: Settings; image?: File | null }) => saveSettings(initial, next, image),
    onSettled: () => { void client.invalidateQueries({ queryKey: ["session"] }); },
    onSuccess: onClose,
  });
  const [childBusy, setChildBusy] = useState(false);
  const busy = childBusy || save.isPending;
  useEffect(() => {
    const el = dialog.current!;
    // 주소로 바로 열었을 때 브라우저가 첫 포커스를 키보드 입력으로 간주할 수 있다.
    el.toggleAttribute("data-initial-focus", document.activeElement === document.body && !navigator.userActivation?.hasBeenActive);
    el.showModal();
    selectedMenu.current?.focus();
    return () => el.close();
  }, []);
  useEffect(() => { content.current?.scrollTo(0, 0); }, [section, detail]);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-label={t("환경설정")} data-detail={detail}
      onKeyDownCapture={(event) => event.currentTarget.removeAttribute("data-initial-focus")}
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={(e) => { if (!busy && e.target === e.currentTarget) onClose(); }}>
      <div className={styles.layout}>
        <div className={styles.sidebar}>
          <header><h2>{t("환경설정")}</h2><button disabled={busy} className={styles.mobile} aria-label={t("닫기")} onClick={onClose}><Icon name="close" /></button></header>
          {sections.map((key) => <button key={key} className={styles.item} aria-current={section === key ? "page" : undefined}
            ref={section === key ? selectedMenu : null}
            disabled={busy} onClick={() => setSettings(key)}>
            <Icon name={key} />{titles[key]}<span className={styles.mobile}><Icon name="next" /></span>
          </button>)}
        </div>
        <section className={styles.panel} data-section={section}>
          <header>
            <button disabled={busy} className={styles.mobile} aria-label={t("돌아가기")} onClick={() => setSettings("menu")}><Icon name="back" /></button>
            <h2>{titles[section]}</h2>
            <button disabled={busy} aria-label={t("닫기")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div ref={content} className={styles.content}>
            {section === "general" && <General />}
            {(section === "profile" || section === "privacy") && settings.isPending && <Skeleton rows={3} />}
            {(section === "profile" || section === "privacy") && settings.isError && <QueryError error={settings.error} retry={() => settings.refetch()} />}
            {settings.data && <div hidden={section !== "profile"}>
              <ProfileFields initial={settings.data} disabled={busy} onSave={save.mutate} />
              {save.isError && <p role="alert">{t("일부 변경만 저장됐을 수 있어요. 입력값과 이미지를 확인하고 다시 저장해 주세요.")}</p>}
            </div>}
            {section === "account" && <AccountPanel onBusyChange={setChildBusy} />}
            {section === "connections" && <ConnectionsPanel onBusyChange={setChildBusy} onClose={onClose} />}
            {section === "usage" && <UsagePanel onBusyChange={setChildBusy} />}
            {section === "plan" && <PlanContent origin="settings" onBusyChange={setChildBusy} />}
            {section === "privacy" && <>
              <BrowserOptions />
              <AccountConsent />
              <Link className={styles.row} href="/terms" onClick={(event) => { if (busy) event.preventDefault(); }}>{t("이용약관")}<Icon name="next" /></Link>
              <Link className={styles.row} href="/privacy" onClick={(event) => { if (busy) event.preventDefault(); }}>{t("개인정보처리방침")}<Icon name="next" /></Link>
            </>}
          </div>
          {section === "profile" && settings.data && <footer><Button form="settings-profile" type="submit" loading={busy}>{t("저장")}</Button></footer>}
        </section>
      </div>
    </dialog>
  );
}

function General() {
  const { locale, changeLocale, t } = useLocale();
  const { preference, setPreference } = useTheme();
  const modes = { system: t("시스템"), light: t("라이트"), dark: t("다크") };
  return <>
    <div className={styles.row}>
      <span>{t("화면 모드")}<small>{t("이 기기에 바로 적용돼요.")}</small></span>
      <div className={styles.modes}>
        {(["system", "light", "dark"] as const).map((mode) => <button key={mode} aria-pressed={mode === preference} onClick={() => setPreference(mode)}>
          <Icon name={mode} size={30} />{modes[mode]}
        </button>)}
      </div>
    </div>
    <label className={styles.row}>
      <span>{t("언어")}<small>{t("메뉴와 안내 문구에 사용할 언어예요.")}</small></span>
      <span className={styles.language}><Icon name="globe" size={16} />
        <select value={locale} onChange={(e) => changeLocale(e.target.value === "en" ? "en" : "ko")}>
          <option value="ko">한국어</option><option value="en">English</option>
        </select>
      </span>
    </label>
  </>;
}
