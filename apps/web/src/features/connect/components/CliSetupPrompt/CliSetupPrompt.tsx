"use client";

import { useState } from "react";
import { accountSetupPrompt, repositorySetupPrompt } from "@/features/landing/setup/prompt";
import { useLocale } from "@/i18n/LocaleProvider";
import { CliCommands } from "../CliCommands/CliCommands";
import { BrowserHelp } from "./BrowserHelp";
import { CliSteps } from "./CliSteps";
import { PromptCopyButton } from "./PromptCopyButton";
import { SetupDisclosure } from "./SetupDisclosure";
import styles from "./CliSetupPrompt.module.scss";

type Props = {
  repositoryId?: string;
  repositoryName?: string;
  /** 프롬프트를 복사하거나 터미널 안내를 열어 CLI 인증을 기다리기 시작할 때 호출한다. */
  onStart?: (source: "ai" | "terminal") => void;
  /** 이 화면에서 CLI 인증을 확인했으면 대기 중 안내를 거둔다. */
  authenticated?: boolean;
};

export function CliSetupPrompt({ repositoryId, repositoryName, onStart, authenticated = false }: Props) {
  const { locale, t } = useLocale();
  const [copied, setCopied] = useState(false);
  const waiting = copied && !authenticated;
  const label = t("프롬프트 복사하기");
  const origin = process.env.SETUP_ORIGIN;
  const prompt = repositoryId ? repositorySetupPrompt(locale, origin, repositoryId, repositoryName) : accountSetupPrompt(locale, origin);
  return (
    <div className={styles.root}>
      <section className={styles.prompt}>
        <h3>{t("AI에게 프롬프트 붙여넣기")}</h3>
        <p>{t("Claude Code, Codex, Antigravity에 붙여넣어 연결하세요.")}</p>
        <PromptCopyButton label={label} actionLabel={label} prompt={prompt}
          hint={waiting ? t("기존 권한이 충분하면 브라우저가 열리지 않아요.") : undefined}
          onCopy={() => {
            setCopied(true);
            onStart?.("ai");
          }} />
      </section>
      {!authenticated && <CliSteps repository={!!repositoryId} copied={copied} />}
      <aside className={styles.recording}>
        <strong>{t("로컬 자동 기록 → ‘검토함에 올려줘’로 제출 → 웹에서 등록")}</strong>
        <p>{t("미완성 내용이나 민감정보가 바로 서버로 올라가지 않도록 먼저 로컬에 모아둬요.")}</p>
        <p>{t("auto는 전체 대화를 자동 업로드하지 않아요. crowdians mode off로 꺼도 연결과 수동 기록은 유지돼요.")}</p>
      </aside>
      <div>
        {waiting && <BrowserHelp repositoryId={repositoryId} />}
        <SetupDisclosure title={t("터미널에서 직접 연결하기")} onOpen={authenticated ? undefined : () => onStart?.("terminal")}>
          <CliCommands repositoryId={repositoryId} initOnly={authenticated} />
        </SetupDisclosure>
      </div>
    </div>
  );
}
