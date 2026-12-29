"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import type { Authorship } from "@/lib/authorship";
import { McpIcon } from "../McpApp/McpApp";
import { AgentIcon } from "../AgentIcon/AgentIcon";
import { Select } from "../Select/Select";
import { authorFilter, authorKey, authorKeys, authorLabel, authorName, type AuthorFilterValue } from "./model";
import styles from "./Author.module.scss";

export { authorFilter, authorLabel, type AuthorFilterValue, type AuthorKey } from "./model";

export function AuthorIcon({ agent, mcpClient }: Authorship) {
  return mcpClient ? <McpIcon app={mcpClient} /> : <AgentIcon agent={authorKey(agent)} />;
}

export function Author({ agent, mcpClient, source, hideIcon }: Authorship & { hideIcon?: boolean }) {
  const { t } = useLocale();
  const name = mcpClient?.name || authorName(agent, t, source);
  return (
    <span className={styles.author}>
      {!hideIcon && (mcpClient ? <McpIcon app={mcpClient} size={16} /> : <AgentIcon agent={authorKey(agent)} size={14} decorative />)}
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
