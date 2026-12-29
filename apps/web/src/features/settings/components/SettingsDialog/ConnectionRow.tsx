import type { ReactNode } from "react";
import { McpIcon } from "@/components/ui/McpApp/McpApp";
import { permissions } from "@/features/connect/model/consent";
import { grantLabel } from "@/features/connect/model/grant";
import type { ConnectedApp } from "@/features/connect/model/types";
import { useLocale } from "@/i18n/LocaleProvider";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { GrantedRepositories } from "./GrantedRepositories";
import styles from "./ConnectionRow.module.scss";

type Props = { client: ConnectedApp; granted: string[]; quickTarget?: string; onEdit: () => void; editor?: ReactNode; onDisconnect: () => void };

export function ConnectionRow({ client, granted, quickTarget, editor, onEdit, onDisconnect }: Props) {
  const { t, locale } = useLocale();
  const { identity, kind, lastRecordAt, lastReadAt } = client;
  const name = identity?.name ?? client.name;
  const cli = kind === "cli";
  const unverified = !cli && !identity?.key;
  const time = [lastRecordAt, lastReadAt].filter((date): date is string => !!date)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const used = time ? t("최근 사용") + " " + formatRelativeTime(time, undefined, locale) : t("사용 기록 없음");

  return <div className={styles.row}>
    <div className={styles.icon}>
      {cli ? <svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true">
        <rect width="20" height="18" rx="4" fill="currentColor" />
        <path d="m5 5 4 4-4 4m6 0h4" fill="none" stroke="var(--color-surface)" strokeWidth="1.5" />
      </svg> : <McpIcon app={identity ?? { name, key: null }} size={22} />}
    </div>
    <div className={styles.title}>
      <bdi>{name}</bdi>
      {!cli && identity?.key && <span className={styles.verified}>{t("등록 확인")}</span>}
      {unverified && <span className={styles.warning}>{t("미확인 앱")}</span>}
      {!(cli && /\bCLI$/i.test(name)) && <span className={unverified ? styles.kind : undefined}>{kind.toUpperCase()}</span>}
    </div>
    <div className={styles.actions}>
      {(cli || kind === "mcp") && !editor && <button type="button" className={styles.edit}
        aria-label={t("{0} 연결 편집", name)} onClick={onEdit}>{t("편집")}</button>}
    <button type="button" disabled={!!editor} className={styles.action} onClick={onDisconnect}
      aria-label={[t("연결됨"), t("연결 해제"), name].join(" · ")}>
      <span className={styles.status}>{t("연결됨")}</span>
      <span className={styles.disconnect}>{t("연결 해제")}</span>
    </button>
    </div>
    {editor ? <>
      <div className={styles.summary}>{client.scopes.map(scope => t(permissions[scope].title)).join(" · ")}</div>
      {editor}
    </> : !cli ? <>
      <div className={styles.summary}>{client.scopes.map(scope => t(permissions[scope].title)).join(" · ")}</div>
      <div className={styles.summary}>
        {client.scopes.includes("candidates:submit") && <>
          <span className={styles.srOnly}>{t("기록 방식")}</span>
          {quickTarget ? <>{t("간편 기록")} · <bdi>{quickTarget}</bdi></> : t("기본 기록")} · {" "}
        </>}
        {used}
      </div>
      <div className={styles.access}>
        {client.repositoryScope === "account" ? t("모든 저장소 · 앞으로 만들 저장소 포함")
          : granted.length ? <GrantedRepositories names={granted} />
          : <span className={styles.noAccess}>{t("허용된 저장소 없음 · 접근 불가")}</span>}
      </div>
    </> : <>
    <dl className={styles.details}>
      <dt>{t("저장소")}</dt>
      <dd>{client.repositoryScope === "account" ? t("모든 저장소 · 앞으로 만들 저장소 포함")
        : granted.length ? <GrantedRepositories names={granted} />
        : <span className={styles.noAccess}>{t("허용된 저장소 없음 · 접근 불가")}</span>}</dd>
      <dt>{t("권한")}</dt>
      <dd>{client.scopes.map(scope => t(permissions[scope].title)).join(" · ")}</dd>
    </dl>
    <div className={styles.meta}>
      {used} · {grantLabel(client, locale)}
    </div>
    </>}
  </div>;
}
