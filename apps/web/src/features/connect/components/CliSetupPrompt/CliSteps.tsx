import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import { useLocale } from "@/i18n/LocaleProvider";
import { accessSummary } from "../../model/grant";
import type { ConnectedApp } from "../../model/types";
import styles from "./CliSteps.module.scss";

type Props = {
  /** 특정 저장소에 연결하는 화면인지 */
  repository: boolean;
  /** 이 화면에서 인증을 확인한 CLI. 프로젝트 연결 결과는 웹에서 알 수 없어 마지막 단계는 끝난 것으로 표시하지 않는다. */
  client?: ConnectedApp;
  terminal?: boolean;
  copied?: boolean;
};

export function CliSteps({ repository, client, copied, terminal = false }: Props) {
  const { locale, t } = useLocale();
  const steps = [
    [terminal ? "CLI 로그인" : "프롬프트 복사·붙여넣기", ""],
    ["브라우저 권한 승인", client ? accessSummary(client, locale) : t("기존 권한이 충분하면 브라우저가 열리지 않아요.")],
    ["프로젝트 폴더 연결 확인", t(terminal ? "아래 터미널 안내에서 남은 단계를 확인하세요."
      : repository ? "AI 대화에서 연결된 저장소 이름을 확인하세요." : "AI 대화에서 연결할 저장소를 고르세요.")],
  ] as const;
  const current = client ? 2 : copied ? 1 : 0;
  return (
    <section className={styles.root}>
      <h3>{t(client ? "진행 상황" : "연결 순서")}</h3>
      <ol>
        {steps.map(([title, help], index) => {
          const state = index < current ? "done" : index === current ? "current" : undefined;
          return (
            <li key={title} data-state={state} aria-current={state === "current" ? "step" : undefined}>
              <span className={styles.mark} aria-hidden="true">{state === "done" ? <Checkmark size={14} /> : index + 1}</span>
              <span className={styles.text}><strong>{t(title)}</strong>{help && <small>{help}</small>}</span>
            </li>
          );
        })}
      </ol>
      {client && terminal && <p className={styles.remaining}>{t("인증이 끝났어요. 프로젝트 폴더에서 crowdians link로 저장소를 연결한 뒤 crowdians link --show로 확인하세요.")}</p>}
    </section>
  );
}
