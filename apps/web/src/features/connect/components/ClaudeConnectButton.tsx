import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import type { Locale } from "@/i18n/locale";
import styles from "./ClaudeConnectButton.module.scss";

export function ClaudeConnectButton({ locale }: { locale: Locale }) {
  return (
    <LinkButton
      href="https://claude.ai/directory/crowdians"
      target="_blank"
      rel="noopener noreferrer"
      variant="secondary"
      size="lg"
      className={styles.connect}
    >
      <AgentIcon agent="claude" size={20} decorative />
      {locale === "ko" ? "Claude에 연결하기" : "Connect to Claude"}
      <span aria-hidden="true">↗</span>
    </LinkButton>
  );
}
