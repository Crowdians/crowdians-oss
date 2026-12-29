"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { messages } from "@/constants/messages";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { useConnections, useGithubRepositories, useGithubStatus, useLinkGithubRepository, useUnlinkGithubRepository } from "../../hooks/use-connect";
import { Block, TabSection } from "../TabSection/TabSection";
import shared from "../ConnectScreen/ConnectScreen.module.scss";
import { GithubRepositoryPicker } from "./GithubRepositoryPicker";
import styles from "./GithubTab.module.scss";

const ERROR_TEXT: Record<string, string> = { cancelled: messages.connect.githubCancelled, not_configured: messages.connect.githubNotConfigured, failed: messages.connect.githubFailed };

export function GithubTab({ repositoryId }: { repositoryId: string }) {
  const { t: msg, locale: lang } = useLocale();
  const connections = useConnections();
  const login = connections.data?.githubLogin ?? null;
  const status = useGithubStatus(repositoryId, login !== null);
  const options = useGithubRepositories(login !== null);
  const link = useLinkGithubRepository(repositoryId);
  const unlink = useUnlinkGithubRepository(repositoryId);
  const [selected, setSelected] = useState("");
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const error = useSearchParams().get("error");
  const connectHref = `/api/connections/github/login?repository_id=${repositoryId}`;

  const linked = status.data?.repositories ?? [];
  const available = (options.data ?? []).filter((r) => !linked.some((l) => l.fullName === r.fullName));

  function connect() {
    const repo = available.find((r) => r.fullName === selected);
    if (!repo) return;
    link.mutate({ fullName: repo.fullName, branch: repo.defaultBranch }, { onSuccess: () => setSelected("") });
  }

  if (connections.isError) return <QueryError error={connections.error} retry={() => connections.refetch()} />;
  if (connections.isPending) return <Skeleton />;
  if (login && status.isError) return <QueryError error={status.error} retry={() => status.refetch()} />;
  if (login && status.isPending) return <Skeleton />;
  return (
    <div className={shared.columns}>
      {login && linked.length > 0 && (
        <TabSection title={msg("커밋과 문서")} description={msg("연결된 저장소의 커밋이 문서 옆에 표시돼요.")}>
          <section className={styles.card} aria-label={msg("연결된 저장소")}>
            <header className={styles.head}><h3>{msg("연결된 저장소")}</h3><span>{msg("{0}개", linked.length)}</span></header>
            {linked.map((r) => (
              <div key={r.fullName} className={styles.row}>
                <span className={styles.rowText}><b>{r.fullName}</b><span>{r.branch}  {msg("· 마지막 동기화")} {formatRelativeTime(r.syncedAt, undefined, lang)}</span></span>
                <span className={styles.synced}><i />{msg("동기화됨")}</span>
                <Button variant="secondary" size="sm" onClick={() => setUnlinking(r.fullName)}>{msg("연결 해제")}</Button>
              </div>
            ))}
          </section>
          <section className={styles.card} aria-label={msg("최근 커밋과 문서")}>
            <header className={styles.head}><h3>{msg("최근 커밋과 문서")}</h3><span>{msg("{0}개", status.data?.commits.length ?? 0)}</span></header>
            {(status.data?.commits ?? []).slice(0, 8).map((c) => (
              <div key={`${c.repositoryFullName}:${c.commitId}`} className={styles.commit}>
                <code>{c.shortId}</code>
                <span className={styles.rowText}>
                  <b>{c.title}</b>
                  {c.documents.length > 0 ? <span>→ {c.documents.map((d) => d.title).join(", ")}</span> : <span>{msg("연결된 문서가 없어요")}</span>}
                </span>
                <time dateTime={c.date}>{formatRelativeTime(c.date, undefined, lang)}</time>
              </div>
            ))}
          </section>
          {unlink.isError && <p role="alert" className={styles.error}>{msg(messages.connect.revokeFailed)}</p>}
        </TabSection>
      )}
      <TabSection title={msg("저장소 연결")} description={msg("GitHub 저장소를 연결하면 문서가 어떤 커밋에서 나왔는지 바로 열어 봐요.")}>
        {error && <p role="alert" className={styles.error}>{msg(ERROR_TEXT[error] ?? messages.connect.githubFailed)}</p>}
        <div className={styles.account}>
          <span className={styles.accountText}>
            <b>{msg("GitHub 계정")}</b>
            <span>{login ? msg("{0}로 연결됨", login) : msg("아직 연결되지 않았어요")}</span>
          </span>
          <a className={styles.accountButton} href={connectHref}>{login ? msg("계정 변경") : msg("GitHub 연결")}</a>
        </div>
        {login && (
          <Block title={msg("저장소 추가")} help={msg("이 저장소에 이어 둘 GitHub 저장소를 더 고를 수 있어요")}>
            {options.isError ? (
              <p role="alert" className={styles.error}>{msg(messages.connect.githubExpired)}</p>
            ) : (
              <div className={styles.addRow}>
                <GithubRepositoryPicker repositories={available.map((r) => r.fullName)} value={selected} onChange={setSelected} disabled={options.isPending} />
                <Button size="md" disabled={!selected} loading={link.isPending} onClick={connect}>{msg("연결하기")}</Button>
              </div>
            )}
            {link.isError && <p role="alert" className={styles.error}>{msg(messages.connect.githubLinkFailed)}</p>}
          </Block>
        )}
        <p className={shared.note}>{msg("커밋 정보만 읽어요. 문서를 GitHub에 올리거나 코드를 저장하지 않아요.")}</p>
      </TabSection>
      <ConfirmDialog
        open={unlinking !== null}
        title={msg("GitHub 저장소 연결을 해제할까요?")}
        description={msg("커밋 표시만 사라지고, 등록한 문서는 그대로 남아요")}
        confirmLabel={msg("연결 해제")}
        danger
        onConfirm={() => { if (unlinking) unlink.mutate(unlinking); setUnlinking(null); }}
        onCancel={() => setUnlinking(null)}
      />
    </div>
  );
}
