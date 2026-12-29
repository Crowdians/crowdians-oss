import type { McpIdentity } from "@/lib/mcp-identity";
import { useLocale } from "@/i18n/LocaleProvider";
import { AgentIcon, brandForName } from "../AgentIcon/AgentIcon";
import styles from "./McpApp.module.scss";

export function McpIcon({ app, size = 24 }: { app: McpIdentity; size?: number }) {
  // Display names select artwork only. Verification always comes from the server key.
  const agent = app.key ?? brandForName(app.name) ?? "mcp";
  return <AgentIcon agent={agent} decorative size={size} />;
}

export function McpName({ app, icon = true }: { app: McpIdentity; icon?: boolean }) {
  const { t } = useLocale();
  return <span className={styles.app}>
    {icon && <McpIcon app={app} size={22} />}
    <bdi>{app.name}</bdi>
    <span className={styles.status} data-verified={!!app.key}>{app.key ? t("등록 확인") : t("미확인 앱")}</span>
  </span>;
}
