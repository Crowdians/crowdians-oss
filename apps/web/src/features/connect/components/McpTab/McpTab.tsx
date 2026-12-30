"use client";

import { isActiveAgent } from "@/features/connect/model/grant";
import { McpAppSteps } from "./McpAppSteps";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useState } from "react";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { useConnections } from "../../hooks/use-connect";
import { ConnectedList } from "../ConnectedList/ConnectedList";
import { Block, Hint, TabSection } from "../TabSection/TabSection";
import { MCP_APPS, mcpAppLabel } from "../../model/mcp-apps";
import styles from "../ConnectScreen/ConnectScreen.module.scss";

const PLACEHOLDER = "<MCP 서버 주소>";

export function McpTab({ repositoryId }: { repositoryId: string }) {
  const { t: msg } = useLocale();
  const connections = useConnections();
  const [appId, setAppId] = useState(MCP_APPS[0]!.id);
  const url = connections.data?.mcpServerUrl ?? msg(PLACEHOLDER);
  const app = MCP_APPS.find((a) => a.id === appId) ?? MCP_APPS[0]!;
  const clients = (connections.data?.clients ?? []).filter((c) => isActiveAgent(c, repositoryId) && c.kind === "mcp");
  if (connections.isError) return <QueryError error={connections.error} retry={() => connections.refetch()} />;
  if (connections.isPending) return <Skeleton />;
  return (
    <div className={styles.columns}>
      {clients.length > 0 && (
        <ConnectedList
          title={msg("연결된 앱")}
          clients={clients}
          variant="mcp"
          displayName={mcpAppLabel}
          footerText={msg("다른 앱을 추가하면 여기에 보여요")}
        />
      )}
      <TabSection step={1} title={msg("연결하기")} description={msg(app.recordOnly
        ? "기록을 요청하면 대화의 요약을 검토함에 보내요."
        : "서버 주소를 에이전트에 등록하면 대화나 작업 중에 이 저장소의 문서를 불러와요.")}>
        <Block title={msg("MCP 서버 주소")} help={msg("모든 에이전트가 같은 주소를 써요")}>
          <CopyBlock label={msg("MCP 서버 주소")} lines={[{ text: url, kind: "command" }]} />
        </Block>
        <Block title={msg("에이전트별 연결 방법")} help={msg("쓰고 있는 에이전트를 골라요")}>
          <McpAppSteps apps={MCP_APPS} app={app} url={url} onSelect={setAppId} />
        </Block>
        <p className={styles.note}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 1.5 2.5 3.8v4.1c0 3.2 2.3 5.7 5.5 6.6 3.2-.9 5.5-3.4 5.5-6.6V3.8L8 1.5Z" />
          </svg>
          {msg(app.recordOnly ? "검토함에 후보를 보내요. 등록은 웹에서 직접 해요." : "MCP는 문서를 읽고 후보를 제출해요. 등록·수정은 검토함에서 해요.")}
        </p>
      </TabSection>
      {app.recordOnly ? <TabSection step={2} title={msg("기록 요청하기")} description={msg("후보 제출 전용 연결이에요. 간편 기록을 선택했다면 대화 중에 이렇게 말해 보세요.")}>
        <Hint title={msg("에이전트에게 이렇게 물어보세요")} lines={[msg("기록해줘"), msg("방금 결정한 것만 기록해줘")]} />
        {app.id === "muse" && (
          <p className={styles.note}>
            {msg("뮤즈에서 기록 완료 여부를 확인하지 못했다면 다시 요청하기 전에 검토함을 확인하세요.")}
          </p>
        )}
      </TabSection> : <TabSection step={2} title={msg("불러오기")} description={msg("대화 중에 AI가 이 저장소의 문서를 찾아 답에 참고해요.")}>
        <Hint title={msg("에이전트에게 이렇게 물어보세요")} lines={[msg("지난번에 알림 시간 어떻게 정하기로 했지?"), msg("설정 화면 관련 결정과 근거를 찾아서 참고해줘")]} />
      </TabSection>}
    </div>
  );
}
