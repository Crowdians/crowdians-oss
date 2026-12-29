"use client";

import Link from "next/link";
import { CliSetupPrompt } from "../CliSetupPrompt/CliSetupPrompt";
import { ExistingProjectDisclosure } from "../ExistingProjectDisclosure/ExistingProjectDisclosure";
import { CliSteps } from "../CliSetupPrompt/CliSteps";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useRepository } from "@/features/repository/hooks/use-repository";
import { useLocale } from "@/i18n/LocaleProvider";
import { useConnections } from "../../hooks/use-connect";
import { useNewCli } from "../../hooks/use-new-cli";
import { isActiveAgent } from "../../model/grant";
import { ConnectedList } from "../ConnectedList/ConnectedList";
import { Hint, TabSection } from "../TabSection/TabSection";
import shared from "../ConnectScreen/ConnectScreen.module.scss";
import styles from "./CliTab.module.scss";

export function CliTab({ repositoryId }: { repositoryId: string }) {
  const { t: msg } = useLocale();
  const { data: repository } = useRepository(repositoryId);
  const connections = useConnections();
  const newCli = useNewCli(repositoryId);
  const clients = (connections.data?.clients ?? []).filter((c) => isActiveAgent(c, repositoryId) && c.kind === "cli");
  // 인증을 기다리는 동안 확인 요청이 실패해도 프롬프트를 유지한다.
  if (connections.isLoadingError) return <QueryError error={connections.error} retry={() => connections.refetch()} />;
  if (connections.isPending) return <Skeleton />;
  return (
    <div className={shared.columns}>
      {clients.length > 0 && (
        <ConnectedList
          title={msg("인증된 CLI")}
          clients={clients}
          variant="cli"
          footerText={msg("다른 기기에서 인증하면 여기에 보여요")}
        />
      )}
      {newCli.client && <CliSteps repository client={newCli.client} terminal={newCli.terminal} />}
      <TabSection step={1} title={msg("연결하기")} description={msg("터미널에서 프로젝트에 CLI를 연결하면 작업 기록을 보내고 저장된 문서를 불러와요.")}>
        <div>
          <CliSetupPrompt repositoryId={repository?.id ?? repositoryId} repositoryName={repository?.name}
            onStart={newCli.start} authenticated={!!newCli.client} />
          <ExistingProjectDisclosure />
        </div>
        <Link className={styles.guide} href="/docs/cli#drafts">{msg("첫 후보 만들고 제출하기")} →</Link>
      </TabSection>
      <TabSection step={2} title={msg("불러오기")} description={msg("대화 중에 AI가 이 저장소의 문서를 찾아 답에 참고해요.")}>
        <Hint title={msg("에이전트에게 이렇게 물어보세요")} lines={[msg("지난번에 알림 시간 어떻게 정하기로 했지?"), msg("설정 화면 관련 결정과 근거를 찾아서 참고해줘")]} />
      </TabSection>
    </div>
  );
}
