"use client";

import Link from "next/link";
import { projectDecisionsPrompt, webChatSummaryPrompt } from "@/features/guide/existing-project-prompts";
import { useLocale } from "@/i18n/LocaleProvider";
import { PromptCopyButton } from "../CliSetupPrompt/PromptCopyButton";
import { SetupDisclosure } from "../CliSetupPrompt/SetupDisclosure";
import styles from "./ExistingProjectDisclosure.module.scss";

export function ExistingProjectDisclosure() {
  const { locale, t } = useLocale();
  const label = t("프롬프트 복사하기");
  const projectLabel = t("프롬프트 복사하기 — 프로젝트 결정 정리");
  const chatLabel = t("프롬프트 복사하기 — 이전 대화 요약");
  return (
    <SetupDisclosure title={t("이미 진행하던 프로젝트 옮겨오기")}>
      <div className={styles.content}>
        <p>{t("프로젝트 내부 파일과 Git 히스토리를 살펴본 뒤, 옮길 항목 목록과 부족한 맥락을 한 번에 질문해요.")}</p>
        <p>{t("답변과 함께 제출에 동의하면 로컬 저장 후 웹 검토함까지 바로 올려 드려요.")}</p>
        <PromptCopyButton label={label} actionLabel={projectLabel} prompt={projectDecisionsPrompt[locale]} />
        <p>{t("같은 묶음(최대 10건) 안의 명시적 참조는 함께 연결할 수 있어요. 분할 제출된 문서 간 관계는 등록 후 문서나 그래프에서 이어 둘 수 있어요.")}</p>
        <h3>{t("이전 대화·세션 참고 (선택)")}</h3>
        <p>{t("참고할 이전 대화나 세션이 있으면 직접 붙여넣거나 지정해 함께 넘기세요. 아래 요청으로 요약만 가져올 수도 있어요.")}</p>
        <PromptCopyButton label={label} actionLabel={chatLabel} prompt={webChatSummaryPrompt[locale]} />
        <Link href={`/${locale}/docs/cli#existing-project`} target="_blank" rel="noopener">
          {t("자세한 안내 보기")} ↗
        </Link>
      </div>
    </SetupDisclosure>
  );
}
