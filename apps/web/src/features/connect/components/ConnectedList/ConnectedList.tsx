"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { messages } from "@/constants/messages";
import { useLocale } from "@/i18n/LocaleProvider";
import { McpIcon, McpName } from "@/components/ui/McpApp/McpApp";
import { openSettings } from "@/features/settings/components/SettingsDialog/SettingsDialog";
import { permissions } from "../../model/consent";
import { Button } from "@/components/ui/Button/Button";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { useRevokeClient } from "../../hooks/use-connect";
import { accessSummary, cliGrantDetails } from "../../model/grant";
import type { ConnectedApp } from "../../model/types";
import styles from "./ConnectedList.module.scss";

type Props = {
  title: string;
  clients: ConnectedApp[];
  variant: "cli" | "mcp";
  emptyText?: string;
  footerText?: string;
  displayName?: (name: string) => string;
};

export function ConnectedList({ title, clients, variant, emptyText, footerText, displayName = (n) => n }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const cli = variant === "cli";
  const revoke = useRevokeClient();
  const [target, setTarget] = useState<ConnectedApp | null>(null);
  const clientName = (c: ConnectedApp) => cli ? (c.renewable ? "Crowdians CLI" : msg("수동 토큰")) : (c.identity?.name ?? displayName(c.name));
  return (
    <section className={styles.card} aria-label={title}>
      {!cli && <header className={styles.head}><h3>{title}</h3><span>{msg("{0}개", clients.length)}</span></header>}
      {clients.map(c => cli ? (
        <details className={styles.cli} key={c.id}>
          <summary>
            <span className={styles.status}><i />{msg("CLI 인증됨")}</span>
            <span>{accessSummary(c, lang)} · {cliGrantDetails(c, lang).at(-1)}</span>
            <span className={styles.toggle}>{msg("상세 보기")} <span aria-hidden="true">▾</span></span>
          </summary>
          <div className={styles.row}>
            <span className={styles.text}>
              <b>{clientName(c)}</b>
              <span className={styles.scope}>{msg(c.repositoryScope === "account" ? "모든 저장소" : c.repositoryScope === "selected" ? "선택한 저장소만" : "저장소 고정")} · {c.scopes.map(s => msg(permissions[s].title)).join(", ")}</span>
              <span className={styles.details}>{cliGrantDetails(c, lang).slice(0, 2).join(" · ")}</span>
            </span>
            <Button variant="secondary" size="sm" aria-haspopup="dialog" onClick={() => setTarget(c)}>{msg("연결 해제")}</Button>
          </div>
        </details>
      ) : (
        <div key={c.id} className={styles.row}>
          <McpIcon app={c.identity ?? { name: clientName(c), key: null }} size={24} />
          <span className={styles.text}>
            <McpName app={c.identity ?? { name: clientName(c), key: null }} icon={false} />
            <span className={styles.details}>{msg("마지막 불러오기 {0} · 불러오기 {1}회", c.lastReadAt ? formatRelativeTime(c.lastReadAt, undefined, lang) : msg("없음"), c.readCount)}</span>
          </span>
          <span className={styles.status}><i />{msg("연결됨")}</span>
          <Button variant="secondary" size="sm" onClick={() => openSettings("connections")}>{msg("설정에서 관리")}</Button>
        </div>
      ))}
      {!clients.length && emptyText && <p className={styles.empty}>{emptyText}</p>}
      {!!clients.length && footerText && <p className={styles.empty}>{footerText}</p>}
      {cli && (
        <ConfirmDialog open={target !== null} danger title={msg("{0} 연결을 해제할까요?", target ? clientName(target) : "")}
          description={msg("이 연결을 쓰는 모든 프로젝트에서 저장소 접근이 중단돼요. 다시 쓰려면 crowdians login으로 승인하세요.")}
          confirmLabel={msg("연결 해제")} pending={revoke.isPending}
          onCancel={() => { revoke.reset(); setTarget(null); }}
          onConfirm={() => { if (target) revoke.mutate(target.id, { onSuccess: () => setTarget(null) }); }}>
          {revoke.isError && <p role="alert" className={styles.error}>{msg(messages.connect.revokeFailed)}</p>}
        </ConfirmDialog>
      )}
    </section>
  );
}
