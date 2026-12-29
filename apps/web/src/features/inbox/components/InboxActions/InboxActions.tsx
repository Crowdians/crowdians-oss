import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { messages } from "@/constants/messages";
import { CliSetupPrompt } from "@/features/connect/components/CliSetupPrompt/CliSetupPrompt";
import { CliSteps } from "@/features/connect/components/CliSetupPrompt/CliSteps";
import { useConnections } from "@/features/connect/hooks/use-connect";
import { useNewCli } from "@/features/connect/hooks/use-new-cli";
import { isActiveAgent } from "@/features/connect/model/grant";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./InboxActions.module.scss";

export function InboxEmptyState({ repositoryId }: { repositoryId?: string }) {
  const { t } = useLocale();
  const connections = useConnections();
  const { client, start, terminal } = useNewCli(repositoryId);
  const disconnected = connections.isSuccess &&
    !connections.data.clients.some(app => isActiveAgent(app, repositoryId));
  const description = client || connections.isPending ? undefined
    : t(disconnected ? messages.inbox.emptyConnectDescription : messages.inbox.emptyDescription);
  const empty = <EmptyState title={t(messages.inbox.emptyTitle)} description={description} />;
  // 방금 인증한 CLI가 있으면 프로젝트 연결이 남아 있으므로 진행 상황을 유지한다.
  if (!client && !connections.isError && !disconnected) return empty;
  return (
    <div className={styles.setup}>
      {empty}
      {client && <CliSteps repository={!!repositoryId} client={client} terminal={terminal} />}
      <CliSetupPrompt repositoryId={repositoryId} onStart={start} authenticated={!!client} />
      <LinkButton variant="ghost" href="/docs/cli">{t("CLI 시작하기")} →</LinkButton>
    </div>
  );
}
