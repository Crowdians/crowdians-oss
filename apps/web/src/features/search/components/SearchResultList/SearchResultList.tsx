"use client";

import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { formatMonthDay } from "@/lib/format/relative-time";
import { cleanSnippet } from "../../model/clean-snippet";
import type { SearchHit } from "../../model/types";
import { SearchLinks } from "../SearchLinks/SearchLinks";
import { Highlighted } from "../Highlighted/Highlighted";
import styles from "./SearchResultList.module.scss";

export function SearchResultList({ items, includeRevisions }: { items: SearchHit[]; includeRevisions: boolean }) {
  return (
    <ul className={styles.list}>
      {items.map((h) => (
        <li key={`${h.documentId}:${h.revisionNumber}`}>
          <Link href={{ pathname: `/documents/${h.documentId}`, query: includeRevisions ? { revision: h.revisionId } : undefined }} className={styles.item}>
            <SearchResultContent hit={h} includeRevisions={includeRevisions} />
          </Link>
          {h.linkCount > 0 && <SearchLinks includeRevisions={includeRevisions} documentId={h.documentId} revisionId={h.revisionId} linkCount={h.linkCount} />}
        </li>
      ))}
    </ul>
  );
}

export function SearchResultContent({ hit: h, includeRevisions }: { hit: SearchHit; includeRevisions: boolean }) {
  const { t: msg, locale: lang } = useLocale();
  return (<>
    <span className={styles.head}><DocTypeBadge type={h.type} /><span className={styles.title}><Highlighted text={h.title} term={h.highlight} /></span></span>
    <span className={styles.snippet}><Highlighted text={cleanSnippet(h.snippet)} term={h.highlight} /></span>
    <span className={styles.meta}><Author agent={h.agent} source={h.source} mcpClient={h.mcpClient} /> · {[h.repositoryName, h.shortId, includeRevisions ? msg("수정본 {0}", h.revisionNumber) : null, formatMonthDay(h.registeredAt, lang)].filter(Boolean).join(" · ")}</span>
  </>);
}
