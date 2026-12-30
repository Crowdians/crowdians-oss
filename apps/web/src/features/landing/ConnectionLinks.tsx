import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { ClaudeConnectButton } from "@/features/connect/components/ClaudeConnectButton";
import type { Locale } from "@/i18n/locale";
import styles from "./ConnectionLinks.module.scss";

const apps = [
  { id: "muse", ko: "뮤즈", en: "Muse" },
  { id: "pickle", ko: "피클", en: "Pickle" },
  { id: "codex", ko: "Codex", en: "Codex" },
  { id: "antigravity", ko: "Antigravity", en: "Antigravity" },
] as const;

export function ConnectionLinks({ locale }: { locale: Locale }) {
  return (
    <nav className={styles.links} aria-label={locale === "ko" ? "앱별 연결 방법" : "App connections"}>
      <ClaudeConnectButton locale={locale} />
      {apps.map(app => (
        <LinkButton key={app.id} href={`/${locale}/docs/mcp#${app.id}`} variant="secondary" className={styles.guide}>
          <AgentIcon agent={app.id} size={18} decorative />
          {locale === "ko" ? app.ko + " 연결 가이드" : app.en + " setup"}
        </LinkButton>
      ))}
    </nav>
  );
}
