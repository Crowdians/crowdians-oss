"use client";

import clsx from "clsx";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { CliCommands } from "@/features/connect/components/CliCommands/CliCommands";
import { CliSetupPrompt } from "@/features/connect/components/CliSetupPrompt/CliSetupPrompt";
import { ExistingProjectDisclosure } from "@/features/connect/components/ExistingProjectDisclosure/ExistingProjectDisclosure";
import { CliSteps } from "@/features/connect/components/CliSetupPrompt/CliSteps";
import { useConnections } from "@/features/connect/hooks/use-connect";
import { useNewCli } from "@/features/connect/hooks/use-new-cli";
import { isActiveAgent } from "@/features/connect/model/grant";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./RepositoryConnectGuide.module.scss";

export function RepositoryConnectGuide({ repositoryId, repositoryName }: { repositoryId: string; repositoryName?: string }) {
  const { t } = useLocale();
  const connections = useConnections();
  const newCli = useNewCli(repositoryId);
  const connected = connections.data?.clients.some(client => client.kind === "cli" && isActiveAgent(client, repositoryId));
  const showInit = connected && !newCli.client;
  return (
    <div className={styles.root}>
      <h1 className={styles.title}>{t("첫 문서를 만들어 보세요")}</h1>
      <p className={styles.subtitle}>{t("AI와 나눈 대화를 저장소로 보내거나 직접 작성할 수 있어요.")}</p>
      {connections.isPending ? <Skeleton /> : connections.isLoadingError ?
        <QueryError error={connections.error} retry={() => connections.refetch()} /> :
        <>
          {newCli.client && <CliSteps repository client={newCli.client} terminal={newCli.terminal} />}
          <div>
            <CliSetupPrompt repositoryId={repositoryId} repositoryName={repositoryName}
              onStart={newCli.start} authenticated={!!newCli.client} />
            <ExistingProjectDisclosure />
          </div>
          {showInit && <>
          <p className={styles.help}>{t("프로젝트 폴더에서 이 저장소에 연결하세요. 자동 기록을 설정하려면 이어서 crowdians agent를 실행하세요.")}</p>
          <CliCommands initOnly repositoryId={repositoryId} />
          </>}
        </>}
      <section className={clsx(styles.write, connections.data && !showInit && styles.attached)}>
        <div>
          <h3>{t("직접 작성하기")}</h3>
          <p>{t("AI 연결 없이 바로 쓸 수 있어요.")}</p>
        </div>
        <LinkButton className={styles.start} variant="secondary" href={`/repositories/${repositoryId}/documents/new`}>
          {t("첫 문서 만들기")}
        </LinkButton>
      </section>
    </div>
  );
}
