import { requestLocale } from "@/i18n/server";
import { BrandMark } from "./BrandMark";
import { NotFoundActions } from "./NotFoundActions";
import styles from "./not-found.module.scss";

export default async function NotFound() {
  const locale = await requestLocale();
  const ko = locale === "ko";

  const shortcuts = ko
    ? [
        { href: "/home", title: "워크스페이스 홈", desc: "최근 저장소와 기록 이어 보기" },
        { href: "/search", title: "문서 검색", desc: "찾던 결정이나 메모 바로 검색" },
        { href: `/${locale}/docs`, title: "시작 가이드", desc: "AI 연결·CLI·MCP 사용법 보기" },
        { href: "/review", title: "검토함", desc: "대기 중인 AI 기록 후보 확인" },
      ]
    : [
        { href: "/home", title: "Workspace home", desc: "Return to your recent repositories" },
        { href: "/search", title: "Search documents", desc: "Find the decision or note you need" },
        { href: `/${locale}/docs`, title: "Getting started", desc: "CLI, MCP, and AI setup guides" },
        { href: "/review", title: "Review inbox", desc: "Check pending AI record candidates" },
      ];

  return (
    <main className={styles.page} lang={locale}>
      <div className={styles.shell}>
        <a href="/" className={styles.brand} aria-label="Crowdians">
          <BrandMark />
          <span>Crowdians · 404</span>
        </a>

        <div className={styles.visual} aria-hidden="true">
          <svg width="220" height="80" viewBox="0 0 220 80" fill="none">
            <line x1="38" y1="44" x2="88" y2="26" className={styles.edge} />
            <line x1="38" y1="44" x2="94" y2="60" className={styles.edge} />
            <line x1="112" y1="26" x2="162" y2="40" className={styles.dashedEdge} />
            <circle cx="28" cy="44" r="10" className={styles.nodeFilled} />
            <circle cx="28" cy="44" r="3.5" className={styles.nodeDot} />
            <circle cx="100" cy="24" r="12" className={styles.nodeFilled} />
            <circle cx="100" cy="24" r="4" className={styles.nodeDot} />
            <circle cx="104" cy="60" r="9" className={styles.nodeFilled} />
            <circle cx="182" cy="40" r="22" className={styles.nodeGhost} />
            <text x="182" y="44" textAnchor="middle" className={styles.nodeLabel}>404</text>
          </svg>
        </div>

        <div className={styles.heading}>
          <h1>{ko ? "이 경로에 남겨둔 기억이 없어요" : "No memory saved at this address"}</h1>
          <p>
            {ko
              ? "주소가 바뀌었거나 삭제된 페이지일 수 있어요. 아래에서 바로 이어서 작업해 보세요."
              : "This page may have moved or been removed. Jump straight back into your work below."}
          </p>
        </div>

        <NotFoundActions locale={locale} />

        <section className={styles.shortcuts} aria-label={ko ? "빠른 이동" : "Quick destinations"}>
          <p className={styles.shortcutsLabel}>
            {ko ? "자주 찾는 곳으로 바로 이동" : "Jump straight to"}
          </p>
          <ul className={styles.grid}>
            {shortcuts.map((item) => (
              <li key={item.href}>
                <a href={item.href} className={styles.card}>
                  <strong>
                    {item.title}
                    <span className={styles.arrow} aria-hidden="true">→</span>
                  </strong>
                  <span>{item.desc}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
