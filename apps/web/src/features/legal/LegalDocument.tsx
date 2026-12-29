import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { requestLocale } from "@/i18n/server";
import { translator } from "@/i18n/messages";
import styles from "./LegalDocument.module.scss";

export type LegalSection = { id: string; title: string; body: ReactNode };
type Props = {
  kind: "terms" | "privacy";
  introduction?: string;
  effectiveDate: string;
  sections: LegalSection[];
};

export async function LegalDocument({ kind, introduction, effectiveDate, sections }: Props) {
  const locale = await requestLocale();
  const t = translator(locale);
  const titles = { terms: "이용약관", privacy: "개인정보처리방침" } as const;
  const contents = (
    <ol>
      {sections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}
    </ol>
  );
  return (
    <div className={styles.page} id="top">
      <header className={styles.header}>
        <div>
          <Link href="/" className={styles.brand} aria-label={t("Crowdians 홈")}>
            <Image src="/assets/auth/logo-mark.svg" alt="" width={32} height={32} />Crowdians
          </Link>
          <nav aria-label={t("약관 및 정책")}>
            {(["terms", "privacy"] as const).map((key) => (
              <Link key={key} href={`/${locale}/${key}`} aria-current={kind === key ? "page" : undefined}>{t(titles[key])}</Link>
            ))}
          </nav>
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.title}>
          <h1>{t(titles[kind])}</h1>
          <p>{effectiveDate}</p>
        </div>
        <nav className={styles.toc} aria-label={t("목차")}>
          <div><strong>{t("목차")}</strong>{contents}</div>
          <details><summary>{t("목차")}</summary>{contents}</details>
        </nav>
        <article className={styles.article}>
          {introduction && <p>{introduction}</p>}
          {sections.map(({ id, title, body }) => (
            <section key={id} id={id} aria-labelledby={`${id}-heading`}>
              <h2 id={`${id}-heading`}>{title}</h2>
              {body}
            </section>
          ))}
          <a className={styles.top} href="#top">{t("맨 위로")} ↑</a>
        </article>
      </main>
    </div>
  );
}
