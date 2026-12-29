"use client";

import Link from "next/link";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useConnections } from "@/features/connect/hooks/use-connect";
import { useLocale } from "@/i18n/LocaleProvider";
import { CliConnectionStatus } from "./CliConnectionStatus";
import shared from "../OnboardingForm.module.scss";
import styles from "./ConnectGuide.module.scss";

const choices = [
  ["claude", "Claude 앱에서 연결", "앱 설정에서 커넥터를 추가해요.", "M9 4H5a1 1 0 0 0-1 1v5a2.5 2.5 0 1 1 0 5v4a1 1 0 0 0 1 1h5a2.5 2.5 0 1 1 5 0h4a1 1 0 0 0 1-1v-5a2.5 2.5 0 1 0 0-5V5a1 1 0 0 0-1-1h-5a2.5 2.5 0 1 0-5 0Z"],
  ["cli", "개발 환경에서 연결", "Claude Code, Codex, Antigravity에 프롬프트를 붙여넣어 연결해요.", "M2 4h20v16H2zM6 9l3 3-3 3m6 0h5"],
] as const;

function ClaudeGuide() {
  const { t } = useLocale();
  const connections = useConnections();
  if (connections.isPending) return <Skeleton />;
  const url = connections.data?.mcpServerUrl;
  if (!url) return <QueryError title={t("MCP 서버 주소를 불러오지 못했어요")} error={connections.error} retry={() => connections.refetch()} />;
  return <>
    <h2 className={styles.label}>{t("MCP 서버 주소")}</h2>
    <CopyBlock label={t("MCP 서버 주소")} lines={[{ text: url, kind: "command" }]} />
    <ol className={styles.steps}>
      <li>{t("Claude 설정에서 커넥터를 열어요.")}</li>
      <li>{t("커스텀 커넥터 추가에서 주소를 붙여 넣고 이름을 Crowdians로 설정해요.")}</li>
      <li>{t("로그인 후 저장소 접근 범위와 필요한 권한을 승인해요.")}</li>
    </ol>
  </>;
}

type Props = { repositoryId: string; method?: "claude" | "cli"; picker: string };
export function ConnectGuide({ repositoryId, method, picker }: Props) {
  const { t } = useLocale();
  if (!method) return <>
    <div className={shared.header}>
      <h1 className={shared.title}>{t("어디에서 AI를 사용하세요?")}</h1>
      <p className={shared.subtitle}>
        {t("방금 만든 저장소를 AI와 연결해 보세요.")}
        <br />
        {t("저장소의 ‘연결’ 메뉴에서 언제든 설정할 수 있어요.")}
      </p>
    </div>
    {choices.map(([key, title, help, icon]) =>
      <Link className={styles.card} key={key} href={picker + "&method=" + key}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d={icon} /></svg>
        <strong>{t(title)}</strong><span aria-hidden>›</span>
        <p>{t(help)}</p>
      </Link>)}
    <div className={styles.later}>
      <LinkButton variant="ghost" href="/home">{t("나중에 연결하기")}</LinkButton>
    </div>
  </>;
  if (method === "cli") return <CliConnectionStatus key={repositoryId} repositoryId={repositoryId} />;
  return <>
    <div className={shared.header}>
      <h1 className={shared.title}>{t("Claude에서 연결하기")}</h1>
      <p className={shared.subtitle}>{t("앱의 커넥터에 아래 주소를 추가하면 Crowdians와 연결할 수 있어요.")}</p>
    </div>
    <ClaudeGuide />
    <div className={styles.actions}>
      <LinkButton href="/home" size="lg">{t("다음")}</LinkButton>
    </div>
  </>;
}
