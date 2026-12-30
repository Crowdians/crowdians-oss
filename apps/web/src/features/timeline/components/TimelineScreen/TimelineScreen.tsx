"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { fromDocumentLink } from "@/features/analytics/activity";
import { useScreenActivity } from "@/features/analytics/screen";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { DocTypeIcon, DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { messages } from "@/constants/messages";
import type { DocumentType } from "@/features/home/model/types";
import { formatDayHeading } from "@/lib/format/relative-time";
import { useTimelinePages, useUndoBatch } from "../../hooks/use-timeline";
import type { BatchInfo, TimelineEventKind, TimelineFilters, TimelineItem } from "../../model/types";
import { TimelineRow } from "../TimelineRow/TimelineRow";
import { TimelineSummary } from "../TimelineSummary/TimelineSummary";
import styles from "./TimelineScreen.module.scss";

const EVENT_TABS: { value: TimelineEventKind | ""; label: string }[] = [
  { value: "", label: "전체" }, { value: "registered", label: "문서 생성" }, { value: "linked", label: "링크 추가" }, { value: "batch", label: "일괄 등록" }, { value: "edited", label: "수정" },
];

function groupByDay(items: TimelineItem[]) {
  const groups: { date: string; items: TimelineItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.date === item.date) last.items.push(item); else groups.push({ date: item.date, items: [item] });
  }
  return groups;
}

export function TimelineScreen({ repositoryId }: { repositoryId: string }) {
  const { t: msg, locale: lang } = useLocale();
  const [filters, setFilters] = useState<TimelineFilters>({ event: "", type: "" });
  const pages = useTimelinePages(repositoryId, filters);
  useScreenActivity("timeline_viewed", repositoryId, pages.isSuccess);
  const undo = useUndoBatch();
  const [undoTarget, setUndoTarget] = useState<BatchInfo | null>(null);

  const items = useMemo(() => pages.data?.pages.flatMap((p) => p.items) ?? [], [pages.data]);
  const groups = useMemo(() => groupByDay(items), [items]);
  const first = pages.data?.pages[0];
  const typeOptions: SelectOption[] = [{ value: "", label: msg("전체") }, ...(Object.entries(DOCUMENT_TYPE_LABEL) as [DocumentType, string][]).map(([value, key]) => ({ value, label: msg(key), icon: <DocTypeIcon type={value} /> }))];

  function confirmUndo() {
    if (!undoTarget) return;
    undo.mutate(undoTarget.registrationId, { onSettled: () => setUndoTarget(null) });
  }

  return (
    <div className={styles.page} data-timeline onClickCapture={fromDocumentLink("timeline")}>
      <header className={styles.titleRow}>
        <h1 className={styles.title}>{msg("저장소 타임라인")}</h1>
        <p className={styles.subtitle}>{msg("문서와 링크는 저장 시각, 일괄 등록은 등록 시각을 기준으로 보여 줘요.")}</p>
      </header>
      <div className={styles.body}>
        <div className={styles.filters}>
          <div className={styles.tabs} role="tablist" aria-label={msg("이벤트 종류")}>
            {EVENT_TABS.map((t) => <button key={t.value} type="button" role="tab" aria-selected={filters.event === t.value} className={styles.tab} onClick={() => setFilters((f) => ({ ...f, event: t.value }))}>{msg(t.label)}</button>)}
          </div>
          <span className={styles.filterLabel}>{msg("문서 유형")}</span>
          <Select listClassName={styles.typeOptions} className={styles.typeFilter} aria-label={msg("문서 유형 필터")} options={typeOptions} value={filters.type} onChange={(v) => setFilters((f) => ({ ...f, type: v as DocumentType | "" }))} />
          {(!filters.event || filters.event === "linked") &&
            <p className={styles.scope}>{msg("링크 추가는 링크를 건 문서의 당시 유형으로 필터링해요.")}</p>}
        </div>
        <div className={styles.list}>
          {undo.isError && <p role="alert" className={styles.error}>{msg(messages.timeline.undoFailed)}</p>}
          {pages.isError ? (
            <QueryError title={msg(messages.timeline.loadFailed)} error={pages.error} retry={() => pages.refetch()} />
          ) : pages.isPending ? (
            <Skeleton label={msg("타임라인을 불러오는 중")} />
          ) : items.length === 0 ? (
            <EmptyState action={(filters.type || filters.event) && (
              <Button variant="secondary" onClick={() => setFilters({ type: "", event: "" })}>{msg("필터 초기화")}</Button>
            )} filtered={Boolean(filters.event || filters.type)} title={msg(filters.event || filters.type ? "조건에 맞는 기록이 없어요" : messages.timeline.empty)} />
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.date} className={styles.day}>
                  <h2 className={styles.dayHeading}>{formatDayHeading(g.date, lang)}</h2>
                  <ol className={styles.rows}>{g.items.map((item) => <TimelineRow key={item.eventId} item={item} undoing={undo.isPending} onUndo={setUndoTarget} />)}</ol>
                </section>
              ))}
              {pages.hasNextPage && <Button variant="secondary" size="md" className={styles.more} loading={pages.isFetchingNextPage} onClick={() => pages.fetchNextPage()}>{msg("이전 기록 더 보기")}</Button>}
            </>
          )}
        </div>
        {first && !pages.isError && <TimelineSummary counts={first.counts30d} agents={first.agents30d} filters={filters} />}
      </div>
      <ConfirmDialog open={undoTarget !== null} title={msg(messages.timeline.undoTitle, undoTarget?.candidateCount ?? 0)} description={msg(messages.timeline.undoDescription)} confirmLabel={msg("되돌리기")} danger onConfirm={confirmUndo} onCancel={() => setUndoTarget(null)} />
    </div>
  );
}
