"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useSession } from "@/features/session/SessionProvider";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { InterestPicker } from "../InterestPicker/InterestPicker";
import { messages } from "@/constants/messages";
import { applyAnswerLimit, EXPERIENCE_LIMIT, isSubmittedExperienceOverLimit, parseExperience, questions, resolveExperienceSubmission } from "../../model/experience";
import { onboardingApi, type Interests } from "../../api";
import shared from "../OnboardingForm.module.scss";
import styles from "./InterestsForm.module.scss";

export function InterestsForm() {
  const { id } = useSession();
  const { t } = useLocale();
  const saved = useQuery({
    queryKey: [id, "onboarding-interests"], queryFn: onboardingApi.getInterests,
    staleTime: Infinity, gcTime: 0,
  });
  if (saved.isPending) return <Skeleton label={t("불러오는 중")} rows={5} />;
  if (saved.isError) return <QueryError title={t("정보를 불러오지 못했어요")} error={saved.error} retry={() => saved.refetch()} />;
  return <InterestFields key={id} initial={saved.data} />;
}

function InterestFields({ initial }: { initial: Interests }) {
  const { t: msg } = useLocale();
  const router = useRouter();
  const [interests, setInterests] = useState(initial.interests);
  const [experience] = useState(() => parseExperience(initial.recentExperience));
  const [index, setIndex] = useState(experience.index);
  const [answers, setAnswers] = useState<Record<number, string>>({ [experience.index]: experience.answer });
  const composing = useRef(false);
  const preCompositionCount = useRef<number | null>(null);
  const current = questions[index] ?? questions[0];
  const question = msg(current.prompt);
  const answer = answers[index] ?? "";
  const count = [...answer].length;
  const save = useMutation({
    mutationFn: onboardingApi.saveInterests,
    onSuccess: () => router.push("/onboarding/repository"),
  });

  const busy = save.isPending || save.isSuccess;
  const overLimit = isSubmittedExperienceOverLimit({ parsed: experience, currentIndex: index, answers });

  function updateAnswer(field: HTMLTextAreaElement, baseCount = count) {
    const value = field.value;
    const next = applyAnswerLimit(value, field.selectionEnd, baseCount, composing.current);
    if (next !== value) {
      const caret = field.selectionEnd - (value.length - next.length);
      field.value = next;
      field.setSelectionRange(caret, caret);
    }
    setAnswers((previous) => ({ ...previous, [index]: next }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (composing.current || overLimit || busy) return;
    const recentExperience = resolveExperienceSubmission({
      initialRaw: initial.recentExperience,
      parsed: experience,
      currentIndex: index,
      answers,
      translate: msg,
    });
    save.mutate({ interests, recentExperience });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className={shared.header}>
        <h1 className={shared.title}>{msg("어떤 분야에 관심이 있으신가요?")}</h1>
        <p className={shared.subtitle}>{msg("관심사를 고르고, 떠오르는 경험이 있다면 한두 문장으로 들려주세요.")}</p>
      </div>
      <div className={shared.fields}>
        <InterestPicker value={interests} onChange={setInterests} disabled={busy} />
        <div>
          <div className={styles.heading}>
            <span id="experience-label">{msg("최근 경험 (선택)")}</span>
            <button type="button" className={styles.change} disabled={busy}
              onClick={() => setIndex((previous) => (previous + 1) % questions.length)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6" />
              </svg>
              {msg("다른 질문 보기")}
            </button>
          </div>
          <div className={styles.card}>
            <label id="experience-question" htmlFor="recent-experience" aria-live="polite">{question}</label>
            <textarea key={index} id="recent-experience" rows={3} disabled={busy}
              aria-labelledby="experience-label experience-question" aria-describedby="experience-count"
              placeholder={msg(current.example)} value={answer}
              onCompositionStart={() => {
                composing.current = true;
                preCompositionCount.current = count;
              }}
              onCompositionEnd={(event) => {
                composing.current = false;
                const baseCount = preCompositionCount.current ?? count;
                preCompositionCount.current = null;
                updateAnswer(event.currentTarget, baseCount);
              }}
              onChange={(event) => updateAnswer(event.currentTarget)}
            />
            <span id="experience-count">{count}/{EXPERIENCE_LIMIT}</span>
          </div>
        </div>
      </div>
      {save.isError && <p role="alert" className={shared.error}>{msg(messages.onboarding.saveFailed)}</p>}
      <div className={`${shared.actions} ${styles.actions}`}>
        <Button type="submit" size="md" disabled={overLimit} loading={busy}>{msg("저장하고 다음")}</Button>
      </div>
    </form>
  );
}
