"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight } from "@/components/ui/ArrowRight";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { useLocale } from "@/i18n/LocaleProvider";
import s from "./PublicHeader.module.scss";

export function PublicHeader({ docs = false, signedIn = false }) {
  const { t, locale, changeLocale } = useLocale();
  const header = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const landing = docs ? (signedIn ? `/landing/${locale}` : "/") : "";

  useEffect(() => {
    const node = header.current!;
    const content = node.closest("[data-page-content]");
    function update() {
      // On mobile, the consent banner can make the content its own scroll container.
      const offset = Math.max(window.scrollY, content?.scrollTop ?? 0);
      node.toggleAttribute("data-compact", offset >= 24);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    content?.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      content?.removeEventListener("scroll", update);
    };
  }, []);

  const links = <>
    <a href={landing + "#features"}>{t("기능")}</a>
    <Link href={`/${locale}/docs`} aria-current={docs ? "page" : undefined}>{t("가이드")}</Link>
    <a href={landing + "#faq"}>FAQ</a>
  </>;
  const localeToggle = (
    <div className={s.localeToggle} role="group" aria-label={t("언어")}>
      {(["ko", "en"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={locale === code}
          aria-label={code === "ko" ? "한국어" : "English"}
          onClick={() => {
            changeLocale(code);
            sheet.current?.close();
          }}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
  const actions = signedIn ? (
    <LinkButton href="/home">{t("홈으로")}</LinkButton>
  ) : docs ? (
    <>
      <LinkButton href="/login" variant="ghost">{t("로그인")}</LinkButton>
      <LinkButton href="/signup" variant="secondary">{t("시작하기")}</LinkButton>
    </>
  ) : (
    <LinkButton href="/login" className={s.getStarted}>{t("시작하기")} <ArrowRight /></LinkButton>
  );
  return <div className={s.slot}>
    <header className={s.header} ref={header}>
      <Link href="/" className={s.brand}>
        <Image unoptimized src="/landing/brand.webp" alt="" width={32} height={32} />Crowdians
      </Link>
      <nav aria-label={t("주요 메뉴")}>{links}</nav>
      <div>{localeToggle}{actions}</div>
      <button type="button" aria-label={t("메뉴 열기")} aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M2 5h20M2 12h20M2 19h20"/></svg>
      </button>
      <dialog ref={sheet} aria-label={t("주요 메뉴")} onClick={e => {
        if (e.target === e.currentTarget || (e.target instanceof Element && e.target.closest("a"))) sheet.current?.close();
      }}>
        <div>
          <strong>{t("메뉴")}</strong>
          <button type="button" aria-label={t("닫기")} onClick={() => sheet.current?.close()}>×</button>
          <nav>{links}</nav>
          <div className={s.mobileLocale}>
            <span>{t("언어")}</span>
            {localeToggle}
          </div>
          <div>{actions}</div>
        </div>
      </dialog>
    </header>
  </div>;
}
