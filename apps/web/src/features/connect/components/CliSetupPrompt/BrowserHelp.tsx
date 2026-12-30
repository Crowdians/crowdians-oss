import { useState } from "react";
import { deviceCodePrompt } from "@/features/landing/setup/prompt";
import { useLocale } from "@/i18n/LocaleProvider";
import { PromptCopyButton } from "./PromptCopyButton";
import { SetupDisclosure } from "./SetupDisclosure";
import styles from "./BrowserHelp.module.scss";

// 웹은 CLI가 만든 인증 링크를 알 수 없다. 링크가 나온 곳을 안내하고, 코드 연결은 사용자가 직접 고를 때만 시작한다.
export function BrowserHelp({ repositoryId }: { repositoryId?: string }) {
  const { locale, t } = useLocale();
  const [copied, setCopied] = useState(false);
  return (
    <SetupDisclosure title={t("브라우저가 열리지 않았어요")}>
      <div className={styles.help}>
        <section>
          <h4>{t("AI 대화창이나 터미널에 나온 링크를 여세요")}</h4>
          <p>{t("링크만 받았다면 AI를 실행한 컴퓨터에서 여세요. 로그인한 사이트 주소와 브라우저 프로필이 같은지 확인하세요.\n8자리 코드도 받았다면 다른 기기에서 링크를 열고 코드를 입력해도 돼요.")}</p>
        </section>
        <section>
          <h4>{t("링크가 없거나 같은 컴퓨터에서 열 수 없나요?")}</h4>
          <p>{t("아래 프롬프트를 AI에 붙여넣으면 확인 코드로 다시 연결해요.")}</p>
          <PromptCopyButton label={t("프롬프트 복사하기")} actionLabel={t("프롬프트 복사하기 — 코드로 연결")}
            prompt={deviceCodePrompt(locale, repositoryId)} onCopy={() => setCopied(true)}
            hint={t(copied ? "AI가 알려 준 링크를 열고 8자리 확인 코드를 입력하세요." : "기존 인증 대기는 종료하고 새로 시작해요.")} />
        </section>
      </div>
    </SetupDisclosure>
  );
}
