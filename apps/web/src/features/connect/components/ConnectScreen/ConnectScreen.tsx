"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { Suspense } from "react";
import { CONNECT_TABS, type ConnectKind } from "../../model/tabs";
import { CliTab } from "../CliTab/CliTab";
import { GithubTab } from "../GithubTab/GithubTab";
import { McpTab } from "../McpTab/McpTab";
import styles from "./ConnectScreen.module.scss";


// AI 연결: CLI / MCP / GitHub 탭은 각각 주소(/connect/{slug})를 가진다.
export function ConnectScreen({ repositoryId, kind }: { repositoryId: string; kind: ConnectKind }) {
  const { t: msg } = useLocale();
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{msg("저장소 연결")}</h1>
      <p className={styles.subtitle}>{msg("프로젝트 폴더는 CLI로, AI 앱은 MCP로 연결해요.")}</p>
      <nav className={styles.tabs} aria-label={msg("연결 방식")}>
        {CONNECT_TABS.map((t) => <Link key={t.slug} href={`/repositories/${repositoryId}/connect/${t.slug}`} className={styles.tab} aria-current={t.slug === kind ? "page" : undefined}>{t.label}</Link>)}
      </nav>
      {kind === "cli" && <CliTab repositoryId={repositoryId} />}
      {kind === "mcp" && <McpTab repositoryId={repositoryId} />}
      {kind === "github" && <Suspense><GithubTab repositoryId={repositoryId} /></Suspense>}
    </div>
  );
}
