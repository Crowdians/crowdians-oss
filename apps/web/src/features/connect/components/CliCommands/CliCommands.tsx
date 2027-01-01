"use client";

import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./CliCommands.module.scss";

const steps = [
  ["CLI 설치", "Node.js 22.24.0 이상에서 터미널에 입력하세요.", "npm install -g @crowdians/cli"],
  ["CLI 로그인", "기존 권한을 먼저 확인해요. 8자리 코드가 나오면 웹에 입력하고 승인하세요.", "crowdians login"],
  ["프로젝트 초기화 및 AI 연결", "프로젝트 폴더에서 로컬 문서함을 만들고 자동 기록할 AI 에이전트와 모드를 선택하세요.", "crowdians init"],
  ["저장소 연결", "웹 저장소에 연결해 검토함 제출과 서버 검색을 사용하세요.", "crowdians link"],
  ["연결 확인", "현재 폴더에 연결된 저장소와 자동 기록 훅 상태를 확인하세요.", "crowdians link --show"],
] as const;

type Props = {
  /** 로그인과 저장소 연결에 같은 저장소를 사용한다. */
  repositoryId?: string;
  /** 이미 인증한 사용자에게 프로젝트 연결 명령만 보여 준다. */
  initOnly?: boolean;
};

/** 터미널에서 직접 연결하는 전체 순서. */
export function CliCommands({ repositoryId, initOnly = false }: Props) {
  const { t } = useLocale();
  const visibleSteps = repositoryId
    ? steps.filter(([, , command]) => command !== "crowdians init").slice(initOnly ? 2 : 0)
    : steps.slice(initOnly ? 2 : 0);
  const withTarget = (command: string) => {
    if (!repositoryId) return command;
    if (command === "crowdians login") return command + " --repo " + repositoryId;
    if (command === "crowdians link") return command + " " + repositoryId;
    return command;
  };
  return (
    <div className={styles.commands}>
      {visibleSteps.map(([title, help, command]) => (
        <section key={command} className={styles.section}>
          <h4>{t(title)}</h4>
          <p>{t(repositoryId && command === "crowdians link"
            ? "프로젝트 폴더에서 이 저장소에 연결하세요. 자동 기록 훅이 아직 없으면 연결 직후 AI 에이전트 선택이 이어져요."
            : help)}</p>
          <CopyBlock label={t("{0} 명령", t(title))} lines={[{
            text: withTarget(command), kind: "command",
          }]} />
          {command.startsWith("npm install") && <p>{t("이미 설치했다면 crowdians --version으로 확인하세요.")}</p>}
        </section>
      ))}
      <p className={styles.note}>{t("Codex와 Claude Code에서 프로젝트 신뢰 여부를 확인하세요. Codex 훅을 선택했다면 Hooks를 켜고 /hooks에서 이 프로젝트의 crowdians hook codex 항목(UserPromptSubmit, Stop)을 검토하세요. 신뢰하는 명령만 승인하고 새 세션에서 다시 확인하세요.")}</p>
    </div>
  );
}
