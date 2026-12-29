"use client";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { useLocale } from "@/i18n/LocaleProvider";
import { documentLinkLimit } from "@/features/links/model/limit";
import { missingTypes, uncertainTypes } from "../../model/probabilities";
import { oversizedCandidates, repositoryCounts } from "../../model/registration";
import type { InboxSubmission } from "../../model/types";
import styles from "./BatchConfirm.module.scss";

type Props = { open: boolean; submissions: InboxSubmission[]; disabled?: boolean; onConfirm: (confirmed: Record<string, number>) => void; onCancel: () => void };

export function BatchConfirm({ open, submissions, disabled, onConfirm, onCancel }: Props) {
  const { t: msg } = useLocale();
  const repositories = repositoryCounts(submissions);
  const total = repositories.reduce((sum, repository) => sum + repository.count, 0);
  const suggested = submissions.some(s => s.candidates.some(c => !c.type));
  const uncertain = uncertainTypes(submissions);
  const affected = oversizedCandidates(submissions);
  return (
    <ConfirmDialog open={open} title={total === 1 ? msg("후보를 등록할까요?") : msg("후보 {0}개를 모두 등록할까요?", total)}
      confirmLabel={affected.length ? msg("링크를 줄이고 등록") : msg("{0}개 등록", total)}
      confirmDisabled={!total || disabled || missingTypes(submissions) > 0}
      onConfirm={() => onConfirm(Object.fromEntries(affected.map(c => [c.id, c.count])))} onCancel={onCancel}>
      <div className={styles.description}>
        {suggested && <p>{msg("유형은 AI 추천을 그대로 적용해요.")}</p>}
        <p>{msg("등록한 뒤에도 되돌릴 수 있어요.")}</p>
        {uncertain > 0 && <p className={styles.uncertain}>{msg("추천이 확실하지 않은 후보가 {0}개 있어요.", uncertain)}</p>}
        {affected.length > 0 && <p className={styles.uncertain}>
          {msg("아래 후보 {0}개는 링크가 줄어들어요. 수정본마다 최대 {1}개만 남아요.", affected.length, documentLinkLimit)}
        </p>}
      </div>
      {affected.length > 0 && <ul className={styles.repositories} aria-label={msg("링크가 줄어드는 후보")}>
        {affected.map(c => <li key={c.id}><span>{c.title}</span><span>{msg("{0}개 → 최대 {1}개", c.count, documentLinkLimit)}</span></li>)}
      </ul>}
      <ul className={styles.repositories}>
        {repositories.map(({ id, name, count }) => <li key={id}><span>{name}</span><span>{msg("{0}개", count)}</span></li>)}
      </ul>
    </ConfirmDialog>
  );
}
