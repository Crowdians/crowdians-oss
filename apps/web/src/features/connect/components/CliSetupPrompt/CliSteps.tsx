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
};

export function CliSteps({ repository, client, terminal = false }: Props) {
  const { locale, t } = useLocale();
  const steps = client ? [
    ["CLI 로그인을 시작했어요", t(terminal ? "터미널에서 직접 실행했어요." : "AI가 실행했어요.")],
    ["브라우저에서 접근 범위와 권한을 승인했어요", accessSummary(client, locale)],
    terminal ? [
      repository ? "이 저장소의 crowdians init --repo 명령을 실행하세요." : "프로젝트 폴더에서 crowdians init을 실행하세요.",
      t(repository ? "이 저장소에 연결한 뒤 crowdians agent로 자동 기록을 설정하세요." : "연결할 저장소와 사용할 에이전트를 선택하세요."),
    ] : ["AI가 이어서 프로젝트를 연결해요", t(repository ? "연결을 마쳤는지는 AI 대화에서 확인하세요." : "AI 대화에서 연결할 저장소를 고르세요.")],
  ] : [
    ["AI가 CLI와 기존 연결을 확인해요", t("설치와 기록 훅 설정 전에 한 번에 물어봐요.")],
    ["필요할 때만 브라우저에서 승인해요", t("8자리 코드가 나오면 웹에 입력하고 권한을 확인하세요.")],
    ["AI가 이어서 프로젝트를 연결해요", t(repository ? "이 저장소에 연결하고 결과는 AI 대화에서 알려 줘요." : "연결할 저장소는 AI 대화에서 골라요.")],
  ];
  return (
    <section className={styles.root}>
      <h3>{t(client ? "진행 상황" : "붙여넣은 뒤에는")}</h3>
      <ol>
        {steps.map(([title, help], index) => {
          const state = !client ? undefined : index < 2 ? "done" : "current";
          return (
            <li key={title} data-state={state} aria-current={state === "current" ? "step" : undefined}>
              <span className={styles.mark} aria-hidden="true">{state === "done" ? <Checkmark size={14} /> : index + 1}</span>
              <span className={styles.text}><strong>{t(title!)}</strong><small>{help}</small></span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
