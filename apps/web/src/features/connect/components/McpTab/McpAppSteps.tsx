import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { useLocale } from "@/i18n/LocaleProvider";
import type { McpApp } from "../../model/mcp-apps";
import styles from "./McpAppSteps.module.scss";

type Props = { apps: McpApp[]; app: McpApp; url: string; onSelect: (id: string) => void };

export function McpAppSteps({ apps, app, url, onSelect }: Props) {
  const { t: msg, locale } = useLocale();
  return <>
    <div className={styles.segment} role="tablist" aria-label={msg("에이전트 선택")}>
      {apps.map((a) => (
        <button key={a.id} type="button" role="tab" aria-selected={a.id === app.id} className={styles.segmentItem} onClick={() => onSelect(a.id)}>
          <AgentIcon agent={a.id} size={16} decorative />
          {a.label}
        </button>
      ))}
    </div>
    <ol className={styles.steps}>
      {app.steps(url, locale).map((step, i) => (
        <li key={i}>
          <span className={styles.stepNo} aria-hidden="true">{i + 1}</span>
          <div>
            <p>{msg(step.text)}</p>
            {step.command && <CopyBlock label={msg("{0} 연결 명령", app.label)} lines={[{ text: step.command, kind: "command" }]} />}
          </div>
        </li>
      ))}
    </ol>
  </>;
}
