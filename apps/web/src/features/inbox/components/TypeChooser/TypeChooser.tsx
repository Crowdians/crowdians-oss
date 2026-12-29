"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import clsx from "clsx";
import { useState } from "react";
import { Select } from "@/components/ui/Select/Select";
import { DOCUMENT_TYPE_LABEL, DocTypeBadge, DocTypeIcon } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { ALL_TYPES, rankedTypes } from "../../model/probabilities";
import type { DocumentType, Probabilities } from "../../model/types";
import styles from "./TypeChooser.module.scss";

type Props = { probabilities: Probabilities | null; suggested?: DocumentType; value: DocumentType | null; pending: boolean; disabled?: boolean; onChange: (type: DocumentType) => void };

// 문서 유형 선택. 서비스 모델의 추천이 있으면 추천 유형부터 가능성과 함께 보여 주고, 나머지 유형은 "다른 유형 보기"로 펼치고 접는다.
export function TypeChooser({ probabilities, suggested, value, pending, disabled, onChange }: Props) {
  const { t: msg } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const ranked = rankedTypes(probabilities, suggested);
  const rankedIds = ranked.map((r) => r.type);
  const remaining = ALL_TYPES.filter((t) => !rankedIds.includes(t));
  const visible = ranked.length > 0 && !expanded ? rankedIds : [...rankedIds, ...remaining];
  // 확률 목록에 없는 유형을 이미 골랐다면 접혀 있어도 보이게 한다.
  const shown = value && !visible.includes(value) ? [...visible, value] : visible;
  const percentOf = (type: DocumentType) => Math.round((probabilities?.[type] ?? 0) * 100);

  if (!ranked.length) {
    return (
      <fieldset className={styles.root} disabled={disabled}>
        <legend className={styles.legend}>
          {msg("문서 유형")}
          <span className={styles.help} role="status">
            {pending ? <><i className={styles.spinner} aria-hidden="true" />{msg("추천 계산 중…")}</>
              : msg(value ? "직접 선택" : "추천 없음 · 유형을 골라 주세요")}
          </span>
        </legend>
        <div className={styles.chips}>
          {ALL_TYPES.map(type => (
            <label key={type} className={clsx(styles.chip, value === type && styles.checked)}>
              <input className={styles.input} type="radio" name="document-type" value={type}
                checked={value === type} onChange={() => onChange(type)} />
              <DocTypeBadge type={type} />
              {value === type && <span aria-hidden="true">✓</span>}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <fieldset className={styles.root} disabled={disabled}>
      <legend className={styles.legend}>{msg("문서 유형")}</legend>
      <p className={styles.explanation}>{msg("숫자는 AI가 추정한 유형별 가능성이에요. 맞지 않으면 등록하기 전에 바꿔 주세요.")}</p>
      <Select className={styles.mobile} listClassName={styles.choices} disabled={disabled} aria-label={msg("유형")} value={value ?? ""} placeholder={msg("유형")}
        options={[...rankedIds, ...remaining].map((type) => {
          const label = msg(DOCUMENT_TYPE_LABEL[type]);
          const percent = percentOf(type);
          return {
            value: type, label, icon: <DocTypeIcon type={type} />, shortLabel: percent > 0 ? `${label} ${percent}%` : label,
            content: <span className={styles.choice}>
              <DocTypeIcon type={type} />
              {label}
              {type === suggested && <span className={styles.tag}>{msg("추천")}</span>}
              {percent > 0 && <span className={styles.percent}>{percent}%</span>}
            </span>,
          };
        })}
        onChange={(choice) => onChange(choice as DocumentType)} />
      <div className={styles.options}>
        {shown.map((type) => {
          const checked = value === type;
          const percent = percentOf(type);
          return (
            <label key={type} className={clsx(styles.option, checked && styles.checked)}>
              <input type="radio" name="document-type" value={type} checked={checked} onChange={() => onChange(type)} className={styles.input} />
              <span className={styles.radio} aria-hidden="true" />
              <DocTypeBadge type={type} />
              {type === suggested && <span className={styles.tag}>{msg("추천")}</span>}
              <span className={styles.bar} aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
              {percent > 0 && <span className={styles.percent}>{percent}%</span>}
            </label>
          );
        })}
      </div>
      {/* 고른 유형은 접어도 남으므로, 그 밖에 숨길 유형이 있을 때만 보여 준다. */}
      {remaining.some((type) => type !== value) && (
        <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {msg(expanded ? "다른 유형 접기" : "다른 유형 보기")}
        </button>
      )}
    </fieldset>
  );
}
