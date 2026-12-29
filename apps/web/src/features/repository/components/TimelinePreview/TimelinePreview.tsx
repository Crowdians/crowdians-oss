"use client";

import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import { EVENT_LABEL, TimelineEventIcon } from "@/features/timeline/components/TimelineRow/TimelineRow";
import { DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import Link from "next/link";
import { formatRelativeTime, formatTimelineDate } from "@/lib/format/relative-time";
import type { TimelineEvent } from "../../model/types";
import { SectionHeader } from "../SectionHeader/SectionHeader";
import styles from "./TimelinePreview.module.scss";

const MAX_ITEMS = 6;

// 같은 수정본의 작성·수정과 링크는 합치고, 실제 일괄 등록은 별도로 보여 준다.
function uniqueByRevision(events: TimelineEvent[]) {
  const seen = new Set<string>();
  return events.filter((event) => {
    if (event.event === "batch") return true;
    if (seen.has(event.revisionId)) return false;
    seen.add(event.revisionId);
    return true;
  }).slice(0, MAX_ITEMS);
}

export function TimelinePreview({ events, repositoryId }: { events: TimelineEvent[]; repositoryId: string }) {
  const { t: msg, locale: lang } = useLocale();
  const items = uniqueByRevision(events);
  return (
    <section className={styles.section}>
      <SectionHeader title={msg("저장소 타임라인")} href={items.length > 0 ? `/repositories/${repositoryId}/timeline` : undefined} />
      <div className={styles.box}>
        {items.length === 0 ? (
          <EmptyState title={msg("저장된 문서가 없습니다")} />
        ) : (
          <ol className={styles.list}>
            {items.map((event) => (
              <li key={event.eventId} className={styles.item}>
                <span className={styles.icon} role="img" aria-label={msg(EVENT_LABEL[event.event])}><TimelineEventIcon event={event.event} /></span>
                <Link href={`/documents/${event.documentId}?revision=${event.revisionId}`} className={styles.link}>
                  <span className={styles.title}>{event.title}</span>
                  <span className={styles.meta}>
                    <Author agent={event.agent} source={event.source} mcpClient={event.mcpClient} />
                    <span className={styles.chip}>{msg(DOCUMENT_TYPE_LABEL[event.type])}</span>
                    <time dateTime={event.occurredAt}>{formatTimelineDate(event.occurredAt, undefined, lang)}</time>
                  </span>
                  <span className={styles.mobileMeta}>
                    {msg("수정본 {0}", event.revisionNumber)} · {formatRelativeTime(event.occurredAt, undefined, lang)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
