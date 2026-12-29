"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import { Popover } from "@/components/ui/Popover/Popover";
import { DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import type { DocumentType } from "@/features/home/model/types";
import styles from "./GraphFilter.module.scss";

const TYPES = Object.keys(DOCUMENT_TYPE_LABEL) as DocumentType[];
type Props = { counts: Record<string, number>; hidden: ReadonlySet<DocumentType>; onToggle: (t: DocumentType) => void; onReset: () => void };

// 문서 유형별로 그래프에 보일 문서를 고른다. 개수는 필터와 무관하게 저장소 전체 기준이다.
export function GraphFilter({ counts, hidden, onToggle, onReset }: Props) {
  const { t: msg } = useLocale();
  return (
    <Popover label={msg("필터")} align="right" triggerClassName={styles.trigger} trigger={<><Image src="/assets/icons/filter.svg" alt="" width={16} height={16} />{msg("필터")}{hidden.size > 0 && <span className={styles.dot} aria-label={msg("필터 적용 중")} />}</>}>
      {() => (
        <div className={styles.panel}>
          <div className={styles.head}><span>{msg("문서 유형")}</span><button type="button" onClick={onReset}>{msg("초기화")}</button></div>
          {TYPES.map((t) => (
            <label key={t} className={styles.row}>
              <input type="checkbox" checked={!hidden.has(t)} onChange={() => onToggle(t)} />
              <Image src={`/assets/icons/type-${t}.svg`} alt="" width={16} height={16} />
              <span className={styles.name}>{msg(DOCUMENT_TYPE_LABEL[t])}</span>
              <span className={styles.count}>{msg("{0}", counts[t] ?? 0)}</span>
            </label>
          ))}
        </div>
      )}
    </Popover>
  );
}
