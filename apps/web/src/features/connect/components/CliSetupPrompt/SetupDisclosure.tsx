import type { ReactNode } from "react";
import styles from "./SetupDisclosure.module.scss";

export function SetupDisclosure({ title, defaultOpen, onOpen, children }: { title: string; defaultOpen?: boolean; onOpen?: () => void; children: ReactNode }) {
  return (
    <details className={styles.root} open={defaultOpen} onToggle={event => {
      if (event.currentTarget.open) onOpen?.();
    }}>
      <summary>
        {title}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </summary>
      <div className={styles.content}>{children}</div>
    </details>
  );
}
