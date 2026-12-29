import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { GITHUB_LINK_ENABLED } from "@/constants/features";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { useConnections } from "@/features/connect/hooks/use-connect";
import { connectApi } from "@/features/connect/api";
import type { ConnectedApp } from "@/features/connect/model/types";
import { repositoriesApi } from "@/features/repositories/api";
import { DEFAULT_SORT } from "@/features/repositories/model/sort";
import { useSession } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { disconnectGithub } from "../../api";
import { ConnectionEditor } from "./ConnectionEditor";
import { ConnectionRow } from "./ConnectionRow";
import shared from "./SettingsDialog.module.scss";
import styles from "./ConnectionsPanel.module.scss";

export function ConnectionsPanel({ onClose, onBusyChange }: { onBusyChange: (busy: boolean) => void; onClose: () => void }) {
  const { t } = useLocale();
  const { id } = useSession();
  const create = useCreateDialog();
  const client = useQueryClient();
  const connections = useConnections();
  const repos = useQuery({ queryKey: [id, "repositories", "settings"], queryFn: () => repositoriesApi.list({ q: "", sort: DEFAULT_SORT }) });
  const [target, setTarget] = useState<ConnectedApp | "github" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const revoke = useMutation({
    onMutate: () => onBusyChange(true),
    onSettled: () => onBusyChange(false),
    mutationFn: (item: ConnectedApp | "github") => item === "github" ? disconnectGithub() : connectApi.revokeClient(item.id),
    onSuccess: async () => {
      await Promise.all(["connections", "repositories"].map((key) => client.invalidateQueries({ queryKey: [id, key] })));
      setTarget(null);
    },
  });
  if (connections.isError && !connections.data) return <QueryError error={connections.error} retry={() => connections.refetch()} />;
  if (repos.isError && !repos.data) return <QueryError error={repos.error} retry={() => repos.refetch()} />;
  if (!connections.data || !repos.data) return <Skeleton rows={3} />;
  const { clients, githubLogin } = connections.data;
  const active = clients.find(c => c.id === editing);
  if (target) return <div className={styles.confirm}>
    <h3>{target === "github" ? "GitHub" : target.identity?.name ?? target.name} · {t("연결을 해제할까요?")}</h3>
    <p>{target === "github" ? t("연결된 GitHub 저장소도 모두 해제돼요. 로그인 방식은 바뀌지 않아요.") : t("이 연결을 사용하는 모든 프로젝트에서 저장소 접근이 중단돼요.")}</p>
    {target !== "github" && <p>{t(target.kind === "cli"
      ? "권한을 바꾸려면 해제 후 crowdians login을 실행하고 다시 승인하세요."
      : "권한을 바꾸려면 해제 후 앱에서 다시 연결하고 승인하세요.")}</p>}
    {revoke.isError && <p role="alert">{t("연결을 해제하지 못했어요.")}</p>}
    <Button variant="secondary" disabled={revoke.isPending} onClick={() => { revoke.reset(); setTarget(null); }}>{t("취소")}</Button>
    <Button variant="danger" loading={revoke.isPending} onClick={() => revoke.mutate(target)}>{t("연결 해제")}</Button>
  </div>;
  if (choosing) return <>
    <h3 className={styles.heading}>{t("저장소 선택")}<Button variant="ghost" onClick={() => setChoosing(false)}>{t("돌아가기")}</Button></h3>
    {repos.data.map((repo) =>
      <a className={shared.row} key={repo.id} href={`/api/connections/github/login?repository_id=${repo.id}`}>{repo.name} ›</a>)}
    {!repos.data.length && <button type="button" className={shared.row} aria-haspopup="dialog" onClick={() => { onClose(); create.open("repository"); }}>{t("첫 저장소 만들기")} ›</button>}
  </>;
  return <>
    <h3 className={styles.heading}>{t("AI 에이전트")}</h3>
    {!!clients.length && <p className={styles.help}>{t(clients.some(c => c.kind === "mcp")
      ? "연결을 유지하면서 접근 범위를 바꿀 수 있어요. MCP 앱은 기록 방식도 바꿀 수 있어요."
      : "연결을 유지하면서 접근 범위를 바꿀 수 있어요.")}</p>}
    {!clients.length && <p>{t("연결된 에이전트가 없어요.")}</p>}
    {(active ? [active] : clients).map((c) => {
      const name = (repoId: string | null) => repos.data.find(repo => repo.id === repoId)?.name ?? t("저장소를 찾을 수 없어요.");
      const granted = c.repositoryScope === "repository" ? [name(c.repositoryId)] : c.repositoryScope === "selected" ? c.repositoryIds.map(name) : [];
      return <ConnectionRow key={c.id} client={c} granted={granted}
        quickTarget={c.quickRecordRepositoryId ? name(c.quickRecordRepositoryId) : undefined}
        onEdit={() => setEditing(c.id)}
        editor={active && <ConnectionEditor client={active} onBusyChange={onBusyChange}
          options={repos.data.map(repo => ({ value: repo.id, label: repo.name }))}
          onClose={() => setEditing(null)} />}
        onDisconnect={() => { setEditing(null); setTarget(c); }} />;
    })}
    {/* 연결 기능을 꺼도 이미 연결한 계정은 해제할 수 있어야 한다. */}
    {!active && (GITHUB_LINK_ENABLED || githubLogin) && <div className={shared.row}>
      <div className={styles.details}>
        <h3>GitHub</h3>
        <small>{githubLogin ? t("{0}로 연결됨", "@" + githubLogin) : t("아직 연결되지 않았어요.")}</small>
      </div>
      {githubLogin ? <Button variant="secondary" onClick={() => setTarget("github")}>{t("연결 해제")}</Button> :
        <Button variant="secondary" onClick={() => setChoosing(true)}>{t("GitHub 연결")}</Button>}
    </div>}
  </>;
}
