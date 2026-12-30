import { useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { usePromptCopy } from "./use-prompt-copy";
import styles from "./PromptCopyButton.module.scss";

type Props = {
  label: string;
  /** 버튼이 하는 일을 화면 낭독기에 알리는 이름 */
  actionLabel: string;
  prompt: string;
  hint?: string;
  onCopy?: () => void;
};

export function PromptCopyButton({ label, actionLabel, prompt, hint, onCopy }: Props) {
  const { t } = useLocale();
  const { status, copy } = usePromptCopy();
  const [expanded, setExpanded] = useState(false);
  const copied = status === "copied";
  return (
    <div className={styles.root}>
      <Button variant="ghost" className={styles.copy} data-copied={copied || undefined} aria-label={actionLabel} onClick={async () => {
        if (await copy(prompt)) onCopy?.();
      }}>
        <span>{label}</span>
        <span className={styles.feedback} aria-live="polite">{copied && t("복사됨")}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {copied ? <path d="m5 12 4 4L19 6" /> : <>
            <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" />
          </>}
        </svg>
      </Button>
      {status === "manual" && <>
        <p role="status" className={styles.blocked}>{t("브라우저에서 자동 복사를 차단했어요. 아래 프롬프트를 선택해 복사한 뒤 사용 중인 에이전트에 붙여넣으세요.")}</p>
      </>}
      {status !== "manual" && <button type="button" className={styles.toggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {t(expanded ? "전체 프롬프트 접기" : "전체 프롬프트 보기")} <span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
      </button>}
      {(expanded || status === "manual") && <code tabIndex={0} onCopy={onCopy}>{prompt}</code>}
      {hint && <p>{hint}</p>}
    </div>
  );
}
