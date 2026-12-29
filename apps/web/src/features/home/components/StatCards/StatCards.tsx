"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { messages } from "@/constants/messages";
import { ProgressBar } from "@/components/ui/ProgressBar/ProgressBar";
import { formatBytes, ratio } from "@/lib/format/bytes";
import { storageUsage } from "../../model/storage-usage";
import type { Home } from "../../model/types";
import styles from "./StatCards.module.scss";

function ChevronRight() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function formatResetCountdown(now: number, msg: (key: string, ...args: (string | number)[]) => string) {
  const kst = new Date(now + KST_OFFSET_MS);
  const daysSinceMonday = (kst.getUTCDay() + 6) % 7;
  const daysUntilMonday = 7 - daysSinceMonday;
  const nextMondayKst = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + daysUntilMonday);
  const remaining = Math.max(MINUTE_MS, nextMondayKst - KST_OFFSET_MS - now);
  const days = Math.floor(remaining / DAY_MS);
  const hours = Math.floor((remaining % DAY_MS) / HOUR_MS);
  if (days > 0) return msg("{0}일 {1}시간 후 초기화", days, hours);
  if (hours > 0) return msg("{0}시간 후 초기화", hours);
  return msg("{0}분 후 초기화", Math.max(1, Math.ceil(remaining / MINUTE_MS)));
}

/** now는 사용량을 불러온 시각이다. 남은 시간을 같은 시점 기준으로 보여 준다. */
export function StatCards({ home, now }: { home: Home; now: number }) {
  const { t: msg, locale: lang } = useLocale();
  const { documents, storage, agentReads } = home;
  const documentLabel = lang === "en" ? "Total documents" : msg("전체 문서");
  const { percent } = storageUsage(storage);
  const usage = percent === null ? msg("0.01% 미만") : `${percent.toLocaleString(lang)}%`;
  const resetLabel = formatResetCountdown(now, msg);
  return (
    <section className={styles.row} aria-label={msg("요약")}>
      <article className={styles.card}>
        <h2 className={styles.label}>{msg("전체 저장소 수")}</h2>
        <div className={styles.group}>
          <p className={styles.value}>{msg("{0}개", home.repositoryCount)}</p>
          <Link href="/repositories" className={styles.link}>{msg("전체 보기")} <ChevronRight /></Link>
        </div>
      </article>
      <article className={styles.card}>
        <h2 className={styles.label}>{documentLabel}</h2>
        <div className={styles.group}>
          <p className={styles.valueRow}>
            <span className={styles.value}>{msg("{0}개", documents.count)}</span>
            <span className={styles.limit}>/ <span>{msg("{0}개", documents.limit)}</span></span>
          </p>
          <ProgressBar value={ratio(documents.count, documents.limit)} label={documentLabel} />
          <p className={styles.help}>{msg("기록 공간 {0} 사용 ({1} 중)", usage, formatBytes(storage.limitBytes, lang))}</p>
        </div>
      </article>
      <article className={styles.card}>
        <h2 className={styles.label}>{msg(messages.usage.sharedReads)}</h2>
        <div className={styles.group}>
          <p className={styles.valueRow}>
            <span className={styles.value}>{agentReads.used.toLocaleString(lang)}</span>
            <span className={styles.limit}>/ <span>{msg("{0}회", agentReads.limit)}</span></span>
          </p>
          <ProgressBar value={ratio(agentReads.used, agentReads.limit)} label={msg("공유 문서 조회 사용량")} />
          <div className={styles.helpRow}>
            <p className={styles.help}>{msg(messages.usage.sharedReadsHelp)}</p>
            <span className={styles.reset}>{resetLabel}</span>
          </div>
        </div>
      </article>
    </section>
  );
}
