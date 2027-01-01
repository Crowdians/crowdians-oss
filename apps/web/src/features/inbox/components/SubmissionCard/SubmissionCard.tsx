"use client";

import { Author, AuthorIcon } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { BatchButton } from "@/features/inbox/components/BatchButton/BatchButton";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { messages } from "@/constants/messages";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { candidateType, missingTypes, needsTypeCheck } from "../../model/probabilities";
import { needsBatchConfirmation } from "../../model/registration";
import { sameAuthor } from "../../model/submission-author";
import type { InboxCandidate, InboxSubmission } from "../../model/types";
import { TypeCheckBadge } from "../TypeCheckBadge/TypeCheckBadge";
import styles from "./SubmissionCard.module.scss";

function CandidateRow({ candidate, submission, href }: { candidate: InboxCandidate; submission: InboxSubmission; href: string }) {
  const { t: msg } = useLocale();
  const type = candidateType(candidate);
  return (
    <li>
      <Link href={href} className={styles.row}>
        {type ? <DocTypeBadge type={type} /> : <span className={styles.undecided}>{msg(messages.inbox.unspecifiedType)}</span>}
        <span className={styles.title}>{candidate.title}</span>
        {!sameAuthor(candidate, submission) && <span className={styles.author}><Author {...candidate} /></span>}
        {needsTypeCheck(candidate) && <TypeCheckBadge />}
        {candidate.isRevision && <span className={styles.chip}>{msg("수정본")}</span>}
        <svg className={styles.chevron} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
      </Link>
    </li>
  );
}

type Props = {
  rows: InboxCandidate[];
  submission: InboxSubmission;
  onRegister: (submission: InboxSubmission) => void;
  registering: boolean;
  disabled?: boolean;
  showTitle?: boolean;
};

export function SubmissionCard({ rows, submission, onRegister, registering, disabled, showTitle }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const { repositoryId } = submission;
  const Heading = showTitle ? "h3" : "h2";
  const titleText = showTitle && submission.title ? submission.title : null;
  const countText = msg("후보 {0}개", submission.candidateCount);
  const label = titleText
    ? `${titleText} · ${countText}`
    : msg("제출 묶음 · 후보 {0}개", submission.candidateCount);
  return (
    <section className={styles.card} aria-label={label}>
      <header className={styles.head}>
        <AuthorIcon {...submission} />
        <div className={styles.info}>
          <Heading className={styles.name}>
            <Link href={`/repositories/${repositoryId}/inbox/${submission.submissionId}`} className={styles.nameLink}>
              {titleText ? (
                <>
                  <span className={styles.nameTitle}>{titleText}</span>
                  <span className={styles.nameCount}>· {countText}</span>
                </>
              ) : (
                <span className={styles.nameTitle}>{label}</span>
              )}
            </Link>
          </Heading>
          <p className={styles.meta}>
            <Author {...submission} hideIcon /> · {formatRelativeTime(submission.submittedAt, undefined, lang)}
          </p>
        </div>
        <BatchButton disabled={disabled || rows.length !== submission.candidates.length} missing={missingTypes([submission])} variant="secondary" size="sm" loading={registering} aria-haspopup={needsBatchConfirmation(submission) ? "dialog" : undefined} onClick={() => onRegister(submission)}>{msg("추천대로 등록")}</BatchButton>
      </header>
      <ul className={styles.rows}>
        {rows.map((candidate) => (
          <CandidateRow key={candidate.candidateId} candidate={candidate} submission={submission} href={`/repositories/${repositoryId}/inbox/${submission.submissionId}?candidate=${candidate.candidateId}`} />
        ))}
      </ul>
    </section>
  );
}
