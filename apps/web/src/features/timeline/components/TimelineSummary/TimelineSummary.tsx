"use client";

import type { TimelineFilters } from "../../model/types";
import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./TimelineSummary.module.scss";

const ROWS: [string, string][] = [["registered", "문서 생성"], ["linked", "링크 추가"], ["edited", "수정"], ["batch", "일괄 등록"]];

// 최근 30일 요약, 기록한 에이전트(시안 오른쪽 열).
export function TimelineSummary({ counts, agents, filters }: { counts: Record<string, number>; agents: Record<string, number>; filters: TimelineFilters }) {
  const { t: msg } = useLocale();
  const filtered = filters.event || filters.type;
  const agentRows = Object.entries(agents).sort((a, b) => b[1] - a[1]);
  return (
    <aside className={styles.side} aria-label={msg("타임라인 요약")}>
      <section className={styles.card}>
        <h2>{msg(filtered ? "최근 30일 · 필터 결과" : "최근 30일 · 전체 기록")}</h2>
        <dl>{ROWS.filter(([key]) => !filters.event || filters.event === key).map(([key, label]) => <div key={key}><dt>{msg(label)}</dt><dd>{msg("{0}", counts[key] ?? 0)}</dd></div>)}</dl>
      </section>
      {filters.event !== "linked" && filters.event !== "batch" && <section className={styles.card}>
        <h2>{msg("작성자별 생성·수정")}</h2>
        <p className={styles.scope}>{msg(filtered ? "최근 30일 · 필터 결과" : "최근 30일 · 전체 기록")}</p>
        {agentRows.length === 0 ? <p className={styles.none}>{msg("아직 없어요")}</p> : <dl>{agentRows.map(([name, n]) => <div key={name}><dt>{name === "human" ? msg("사용자") : <Author agent={name} />}</dt><dd>{msg("{0}", n)}</dd></div>)}</dl>}
      </section>}
    </aside>
  );
}
