import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { useLocale } from "@/i18n/LocaleProvider";
import type { CliOutcome } from "../../model/cli-outcome";
import { StatusIcon } from "./StatusIcon";
import styles from "./CliNotice.module.scss";

// 승인 탭은 로그인 명령을 실행한 경로를 알 수 없다.
const notices = {
  success: ["success", "CLI 인증 완료", "이 창을 닫고 AI 대화나 터미널로 돌아가세요.\n직접 로그인했다면 연결 안내의 crowdians init 명령을 실행하세요."],
  failed: ["denied", "CLI 인증을 마치지 못했어요", "자세한 내용은 터미널이나 AI 대화에서 확인하세요."],
  approved: ["success", "접근을 승인했어요", "이 창을 닫아도 돼요.\n인증 결과는 AI 대화나 터미널에서 확인하세요."],
  denied: ["denied", "연결 요청을 거절했어요", "이 요청으로는 계정에 접근할 수 없어요."],
  codeExpired: ["expired", "CLI 연결 세션이 만료됐어요", "코드를 발급한 지 10분이 지났어요.\n터미널이나 AI 대화에서 새 코드를 받아 다시 연결하세요."],
  requestExpired: ["expired", "CLI 연결 세션이 만료됐어요", "연결을 요청한 지 10분이 지났어요.\n터미널에서 아래 명령을 실행하거나 AI에게 다시 요청하세요."],
  decided: ["denied", "이미 처리된 요청이에요", "연결 결과는 터미널이나 AI 대화에서 확인하세요."],
  notFound: ["denied", "연결 요청을 찾을 수 없어요", "기존 인증 대기를 종료한 뒤 터미널에서 다시 로그인하거나 AI에게 새 연결을 요청하세요."],
  switched: ["denied", "새 연결 요청이 필요해요", "기존 인증 대기를 종료한 뒤 터미널에서 다시 로그인하거나 AI에게 새 연결을 요청하세요."],
  targetUnavailable: ["denied", "이 계정에서는 저장소를 연결할 수 없어요", "저장소 소유 계정으로 전환하면 이 요청을 이어갈 수 있어요.\n삭제된 저장소라면 다른 저장소에서 다시 시작하세요."],
} as const satisfies Record<CliOutcome, readonly ["success" | "expired" | "denied", string, string]>;

const announced: CliOutcome[] = ["success", "approved", "denied"];

export function CliNotice({ outcome, children }: { outcome: CliOutcome; children?: ReactNode }) {
  const { t } = useLocale();
  const [status, title, help] = notices[outcome];
  return (
    <section className={styles.notice} role={announced.includes(outcome) ? "status" : "alert"}>
      <StatusIcon status={status} className={styles.icon} />
      <h1>{t(title)}</h1>
      <p>{t(help)}</p>
      {outcome === "requestExpired" && (
        <div className={styles.command}>
          <CopyBlock label={t("CLI 로그인 명령")} lines={[{ kind: "command", text: "crowdians login" }]} />
        </div>
      )}
      {outcome === "codeExpired" && (
        <Button size="lg" className={styles.newCode} onClick={() => window.location.replace("#device")}>
          {t("새 코드 입력")}
        </Button>
      )}
      {children}
    </section>
  );
}
