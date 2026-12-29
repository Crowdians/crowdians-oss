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
    <li className={styles.row}>
      {type ? <DocTypeBadge type={type} /> : <span className={styles.undecided}>{msg(messages.inbox.unspecifiedType)}</span>}
      <span className={styles.title}>{candidate.title}</span>
      {!sameAuthor(candidate, submission) && <span className={styles.author}><Author agent={candidate.agent} source={candidate.source} mcpClient={candidate.mcpClient} /></span>}
      {needsTypeCheck(candidate) && <TypeCheckBadge />}
      {candidate.isRevision && <span className={styles.chip}>{msg("수정본")}</span>}
      <Link href={href} className={styles.open}>
        <span>{msg("검토하기")}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
      </Link>
    </li>
  );
}

type Props = { submission: InboxSubmission; repositoryId: string; onRegister: (submission: InboxSubmission) => void; registering: boolean };

export function SubmissionCard({ submission, repositoryId, onRegister, registering }: Props) {
  const { t: msg, locale: lang } = useLocale();
  return (
    <section className={styles.card} aria-label={submission.title}>
      <header className={styles.head}>
        <AuthorIcon agent={submission.agent} mcpClient={submission.mcpClient} />
        <div className={styles.info}>
          <h2 className={styles.name}><Link href={`/repositories/${repositoryId}/inbox/${submission.submissionId}`}>{submission.title}</Link></h2>
          <p className={styles.meta}>
            <Author agent={submission.agent} source={submission.source} mcpClient={submission.mcpClient} hideIcon /> · {formatRelativeTime(submission.submittedAt, undefined, lang)}
            <span className={styles.mobileCount}> · {msg("후보 {0}개", submission.candidateCount)}</span>
          </p>
        </div>
        <span className={styles.count}>{msg("후보 {0}개", submission.candidateCount)}</span>
        <BatchButton missing={missingTypes([submission])} variant="secondary" size="sm" loading={registering} aria-haspopup={needsBatchConfirmation(submission) ? "dialog" : undefined} onClick={() => onRegister(submission)}>{msg("추천대로 등록")}</BatchButton>
      </header>
      <ul className={styles.rows}>
        {submission.candidates.map((candidate) => (
          <CandidateRow key={candidate.candidateId} candidate={candidate} submission={submission} href={`/repositories/${repositoryId}/inbox/${submission.submissionId}?candidate=${candidate.candidateId}`} />
        ))}
      </ul>
    </section>
  );
}
