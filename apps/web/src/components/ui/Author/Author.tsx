"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import type { Authorship } from "@/lib/authorship";
import { McpIcon } from "../McpApp/McpApp";
import { AgentIcon } from "../AgentIcon/AgentIcon";
import { Select } from "../Select/Select";
import { authorFilter, displayedAuthor, authorKeys, authorLabel, authorName, type AuthorFilterValue } from "./model";
import styles from "./Author.module.scss";

export { authorFilter, authorLabel, type AuthorFilterValue, type AuthorKey } from "./model";

export function AuthorIcon({ decorative = false, ...props }: Authorship & { size?: number; decorative?: boolean }) {
  return props.mcpClient && !props.originProvider
    ? <McpIcon app={props.mcpClient} size={props.size} />
    : <AgentIcon agent={displayedAuthor(props)} size={props.size} decorative={decorative} />;
}

export function RecordingTool({ agent, originProvider, source, mcpClient }: Authorship) {
  const { t } = useLocale();
  if (!originProvider || originProvider === agent || agent === "human") return null;
  return <span className={styles.tool}>{t("기록 도구: {0}", mcpClient?.name || authorName(agent, t, source))}</span>;
}

export function Author(props: Authorship & { hideIcon?: boolean }) {
  const { t } = useLocale();
  const { agent, originProvider, mcpClient, source, hideIcon } = props;
  const name = originProvider ? authorName(originProvider, t, source) : mcpClient?.name || authorName(agent, t, source);
  return (
    <span className={styles.author}>
      {!hideIcon && <AuthorIcon {...props} size={mcpClient ? 16 : 14} decorative />}
      <span className={styles.name} title={name} dir="auto">{name}</span>
      {mcpClient && !mcpClient.key && <span className={styles.warning}>{t("미확인 앱")}</span>}
    </span>
  );
}

export function AuthorFilter({ value, onChange, wide }: { value: AuthorFilterValue; onChange: (value: AuthorFilterValue) => void; wide?: boolean }) {
  const { t } = useLocale();
  const options = ["", ...authorKeys].map((key) => {
    const label = key === "human" ? t("사용자") : key ? authorLabel(key, t) : t("전체");
    return { value: key, label, shortLabel: t("작성자: {0}", label), content: key && key !== "human" ? <Author agent={key} /> : label };
  });
  return <Select className={wide ? styles.wide : styles.filter} listClassName={styles.options} portal={wide}
    aria-label={t("작성자 필터")} options={options} value={value} onChange={(v) => onChange(authorFilter(v))} />;
}
