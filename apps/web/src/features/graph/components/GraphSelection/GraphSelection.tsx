"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { useDocument } from "@/features/documents/hooks/use-documents";
import type { GraphEdge, GraphNode } from "../../model/types";
import { markdownExcerpt } from "@/lib/text/markdown-excerpt";
import styles from "./GraphSelection.module.scss";

type Props = {
  node: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  onSelect: (target: GraphNode | null) => void;
};

export function GraphSelection({ node, nodes, edges, onSelect }: Props) {
  const { t } = useLocale();
  const doc = useDocument(node.documentId);
  const byId = new Map(nodes.map((item) => [item.documentId, item]));
  const outgoing: GraphNode[] = [];
  const incoming: GraphNode[] = [];
  for (const { source, target } of edges) {
    const linked = byId.get(target);
    const author = byId.get(source);
    if (source === node.documentId && linked) outgoing.push(linked);
    if (target === node.documentId && author) incoming.push(author);
  }
  const excerpt = doc.data && markdownExcerpt(doc.data.markdown);

  function group(heading: string, items: GraphNode[]) {
    if (!items.length) return null;
    return <section>
      <h3>{t(heading, items.length)}</h3>
      {items.map((item) => (
        <button type="button" key={item.documentId} className={styles.row} onClick={() => onSelect(item)}>
          <Image src={`/assets/icons/type-${item.type}.svg`} alt="" width={14} height={14} />
          <span>{item.title}</span>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="m4 2 4 4-4 4" stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
    </section>;
  }

  return (
    <aside className={styles.card} aria-label={t("선택한 문서")}>
      <div className={styles.header}>
        <span className={styles.type}><Image src={`/assets/icons/type-${node.type}.svg`} alt="" width={14} height={14} />{t(DOCUMENT_TYPE_LABEL[node.type])}</span>
        <button type="button" aria-label={t("닫기")} onClick={() => onSelect(null)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <h2 className={styles.title} aria-live="polite">{node.title}</h2>
      {doc.isPending && <Skeleton rows={1} />}
      {doc.isError && <QueryError resource="document" error={doc.error} retry={() => doc.refetch()} />}
      {doc.isSuccess && excerpt && <p className={styles.excerpt}>{excerpt}</p>}
      <div className={styles.relations}>
        {group("이 문서가 링크한 문서 ({0})", outgoing)}
        {group("이 문서를 링크한 문서 ({0})", incoming)}
        {!outgoing.length && !incoming.length && <p className={styles.none}>{t("이어진 문서가 없어요")}</p>}
      </div>
      <LinkButton href={`/documents/${node.documentId}`} variant="secondary" size="md">{t("문서 열기")}</LinkButton>
    </aside>
  );
}
