"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { buildHeatmap, levelFor } from "../../model/heatmap";
import type { Activity } from "../../model/types";
import styles from "./ActivitySection.module.scss";

const LEVEL_CLASS = [styles.l0, styles.l1, styles.l2, styles.l3] as const;

export function ActivitySection({ activity }: { activity: Activity }) {
  const { t: msg, locale: lang } = useLocale();
  const { weeks, monthLabels } = buildHeatmap(activity.daily, lang);
  const stats = [
    { value: msg("{0}개", activity.todayCreated), label: msg("오늘 생성 문서") },
    { value: msg("{0}개", activity.dailyMax), label: msg("하루 최대 생성 문서") },
    { value: msg("{0}일", activity.longestStreak), label: msg("최장 연속 기록") },
    { value: msg("{0}일", activity.currentStreak), label: msg("현재 연속 기록") },
  ];
  return (
    <section className={styles.section}>
      <h2 className={styles.title}>{msg("내 활동 내역")}</h2>
      <div className={styles.body}>
        <div className={styles.heatmap}>
          <div className={styles.grid} style={{ gridTemplateColumns: `repeat(${Math.max(weeks.length, 1)}, minmax(0, 1fr))` }} role="img" aria-label={msg("최근 12개월 일별 문서 작성·수정 활동")}>
            {weeks.map((week, w) =>
              week.map((cell, d) =>
                cell ? <span key={`${w}-${d}`} className={`${styles.cell} ${LEVEL_CLASS[levelFor(cell.count)]}`} title={msg("{0} · {1}개", cell.date, cell.count)} /> : <span key={`${w}-${d}`} className={styles.blank} />,
              ),
            )}
          </div>
          <div className={styles.months} aria-hidden="true">
            {monthLabels.map((m) => (
              <span key={m.week} className={styles.month} style={{ left: `${(m.week / Math.max(weeks.length, 1)) * 100}%` }}>{m.label}</span>
            ))}
          </div>
        </div>
        <dl className={styles.stats}>
          {stats.map((s) => (
            <div key={s.label} className={styles.stat}>
              <dd className={styles.statValue}>{s.value}</dd>
              <dt className={styles.statLabel}>{s.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
