"use client";

import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import type { ReactNode } from "react";
import clsx from "clsx";
import Link from "next/link";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { messages } from "@/constants/messages";
import { candidateType, needsTypeCheck } from "../../model/probabilities";
import { sameAuthor } from "../../model/submission-author";
import type { InboxSubmission } from "../../model/types";
import { TypeCheckBadge } from "../TypeCheckBadge/TypeCheckBadge";
import styles from "./CandidateRail.module.scss";

type Props = { children: ReactNode; timedOut: boolean; submission: InboxSubmission; currentId: string; hrefFor: (candidateId: string) => string };

// 오른쪽 "이 제출의 후보" 목록. 지금 보는 후보는 카드로 강조한다.
export function CandidateRail({ children, timedOut, submission, currentId, hrefFor }: Props) {
  const { t: msg } = useLocale();
  return (
    <aside className={styles.root} aria-label={msg("이 제출의 후보")}>
      <h2 className={styles.title}>{msg("이 제출의 후보")}</h2>
      {children}
      <ul className={styles.list}>
        {submission.candidates.map((c) => {
          const current = c.candidateId === currentId;
          const type = candidateType(c);
          return (
            <li key={c.candidateId}>
              <Link scroll={false} href={hrefFor(c.candidateId)} aria-current={current ? "true" : undefined} className={clsx(styles.item, current && styles.current)}>
                <span className={styles.top}>
                  {type ? <DocTypeBadge type={type} /> : <span className={styles.undecided}>{msg(!timedOut && c.decisionStatus === "pending" ? "추천 계산 중…" : messages.inbox.unspecifiedType)}</span>}
                  {needsTypeCheck(c) && <TypeCheckBadge />}
                </span>
                <span className={styles.name}>{c.title}</span>
                {!sameAuthor(c, submission) && <Author {...c} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
