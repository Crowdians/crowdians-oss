"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { fromDocumentLink } from "@/features/analytics/activity";
import { useScreenActivity } from "@/features/analytics/screen";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { messages } from "@/constants/messages";
import type { DocumentType } from "@/features/home/model/types";
import { visibleGraph } from "../../model/visible-graph";
import type { GraphNode } from "../../model/types";
import { useGraph } from "../../hooks/use-graph";
import { GraphCanvas } from "../GraphCanvas/GraphCanvas";
import { GraphFilter } from "../GraphFilter/GraphFilter";
import { GraphSelection } from "../GraphSelection/GraphSelection";
import styles from "./GraphScreen.module.scss";

const ZOOM_STEP = 0.25, ZOOM_MIN = 0.5, ZOOM_MAX = 2;

export function GraphScreen({ repositoryId }: { repositoryId: string }) {
  const { t: msg } = useLocale();
  const graph = useGraph(repositoryId);
  useScreenActivity("graph_viewed", repositoryId, graph.isSuccess);
  const focus = useSearchParams().get("document_id");
  const [selectedId, setSelectedId] = useState<string | null>(focus);
  const [hidden, setHidden] = useState<ReadonlySet<DocumentType>>(new Set());
  const [allLabels, setAllLabels] = useState<boolean>();
  const [zoom, setZoom] = useState(1);

  const data = graph.data;
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const n of data?.nodes ?? []) c[n.type] = (c[n.type] ?? 0) + 1; return c; }, [data]);
  const visible = useMemo(() => visibleGraph(data, hidden), [data, hidden]);
  const selected = visible.nodes.find((n) => n.documentId === selectedId) ?? null;

  if (graph.isError) return <QueryError title={msg(messages.document.graphLoadFailed)} error={graph.error} retry={() => graph.refetch()} />;
  if (!data) return <Skeleton label={msg("링크 그래프를 불러오는 중")} />;

  const toggle = (t: DocumentType) => setHidden((prev) => { const next = new Set(prev); if (next.has(t)) next.delete(t); else next.add(t); return next; });
  function selectRelated(target: GraphNode | null) {
    if (target && hidden.has(target.type)) toggle(target.type);
    setSelectedId(target?.documentId ?? null);
  }
  const dense = visible.nodes.length > 20;
  const showLabels = !dense || (allLabels ?? zoom > 1);
  const tooFew = data.documentCount < 2;

  return (
    <div className={styles.page} onClickCapture={fromDocumentLink("graph")}>
      <div className={styles.bar}>
        <h1 className={styles.heading}>{msg("링크 그래프")}</h1>
        <GraphFilter counts={counts} hidden={hidden} onToggle={toggle} onReset={() => setHidden(new Set())} />
      </div>
      {tooFew ? (
        <div className={styles.empty}>
          <EmptyState title={msg("링크할 문서가 아직 부족해요")} description={msg("문서가 2개 이상 등록되면 링크로 이어진 모습을 볼 수 있어요. 검토함에서 에이전트가 보낸 후보를 등록해 보세요.")} action={<LinkButton href={`/repositories/${repositoryId}/inbox`} size="md">{msg("검토함으로 가기")}</LinkButton>} />
        </div>
      ) : !visible.nodes.length ? (
        <div className={styles.empty}><EmptyState filtered title={msg("필터에 맞는 문서가 없어요")} /></div>
      ) : (
        <>
          <div className={styles.canvas}><GraphCanvas showLabels={showLabels} nodes={visible.nodes} edges={visible.edges} selectedId={selected?.documentId ?? null} zoom={zoom} onSelect={setSelectedId} /></div>
          {selected && <GraphSelection node={selected} nodes={data.nodes} edges={data.edges} onSelect={selectRelated} />}
        </>
      )}
      <div className={styles.footer}>
        {!tooFew && (
          <div className={styles.zoom} role="group" aria-label={msg("확대/축소")}>
            <button type="button" aria-label={msg("축소")} disabled={zoom <= ZOOM_MIN} onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}>−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label={msg("확대")} disabled={zoom >= ZOOM_MAX} onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}>+</button>
          </div>
        )}
        {dense && <label className={styles.labels}>
          <input type="checkbox" checked={showLabels} onChange={event => setAllLabels(event.target.checked)} />
          {msg("라벨 모두 보기")}
        </label>}
        <div className={styles.stats} role="status">
          {!tooFew && <span>{msg("표시 중 · 문서 {0}개 · 링크 {1}개", visible.nodes.length, visible.edges.length)}</span>}
          <span>{msg("전체 · 문서 {0}개 · 링크 {1}개", data.documentCount, data.linkCount)}</span>
        </div>
      </div>
    </div>
  );
}
