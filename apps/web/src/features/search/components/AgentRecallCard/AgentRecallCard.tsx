"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { CopyChip } from "@/features/documents/components/CopyChip/CopyChip";
import styles from "./AgentRecallCard.module.scss";

// 같은 검색을 에이전트에서 하는 방법. 검색어가 있으면 그 검색어로 명령을 만들어 준다.
export function AgentRecallCard({ query, connectHref }: { query: string; connectHref: string }) {
  const { t: msg } = useLocale();
  const q = query.trim();
  return (
    <aside className={styles.card} aria-label={msg("에이전트에서 불러오기")}>
      <h2 className={styles.title}>{msg("에이전트에서 불러오기")}</h2>
      <p className={styles.text}>{msg("같은 검색을 작업 중인 에이전트에서도 할 수 있어요. 찾은 문서는 에이전트가 바로 참고해요.")}</p>
      <div className={styles.copy}><CopyChip text={q ? `crowdians search "${q}"` : msg("crowdians search \"검색어\"")} label={msg("검색 명령 복사")} /></div>
      <p className={styles.text}>{msg("MCP로 연결했다면 대화 중에 “알림 시간 결정 찾아줘”라고 물어보세요.")}</p>
      <Link href={connectHref} className={styles.link}>{msg("AI 연결 설정 →")}</Link>
    </aside>
  );
}
