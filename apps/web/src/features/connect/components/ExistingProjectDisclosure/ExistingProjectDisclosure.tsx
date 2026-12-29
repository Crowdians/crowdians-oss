"use client";

import Link from "next/link";
import { projectDecisionsPrompt, webChatSummaryPrompt } from "@/features/guide/existing-project-prompts";
import { useLocale } from "@/i18n/LocaleProvider";
import { PromptCopyButton } from "../CliSetupPrompt/PromptCopyButton";
import { SetupDisclosure } from "../CliSetupPrompt/SetupDisclosure";
import styles from "./ExistingProjectDisclosure.module.scss";

export function ExistingProjectDisclosure() {
  const { locale, t } = useLocale();
  const projectLabel = t("프로젝트 결정 정리 프롬프트 복사하기");
  const chatLabel = t("대화 요약 프롬프트 복사하기");
  return (
    <SetupDisclosure title={t("이미 진행하던 프로젝트 옮겨오기")}>
      <div className={styles.content}>
        <p>{t("Crowdians를 쓰기 전부터 진행하던 프로젝트가 있나요? crowdians init으로 연결한 뒤 프로젝트 폴더에서 코딩 에이전트에게 아래 요청을 보내세요. 확인된 주요 결정을 로컬 후보로 저장해요.")}</p>
        <PromptCopyButton label={projectLabel} actionLabel={projectLabel} prompt={projectDecisionsPrompt[locale]} />
        <h3>{t("웹 대화 요약 (선택)")}</h3>
        <p>{t("ChatGPT나 Claude 웹 대화에서 요약을 요청한 뒤 위 프롬프트와 함께 에이전트에게 붙여넣으세요.")}</p>
        <PromptCopyButton label={chatLabel} actionLabel={chatLabel} prompt={webChatSummaryPrompt[locale]} />
        <Link href={`/${locale}/docs/cli#existing-project`} target="_blank" rel="noopener">
          {t("자세한 안내 보기")} ↗
        </Link>
      </div>
    </SetupDisclosure>
  );
}
