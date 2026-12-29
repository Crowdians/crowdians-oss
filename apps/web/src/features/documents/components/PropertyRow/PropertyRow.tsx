import type { ReactNode } from "react";
import styles from "./PropertyRow.module.scss";

type IconName = "type" | "links" | "commit" | "history" | "visibility" | "recall";

const PATHS: Record<IconName, ReactNode> = {
  type: <><path d="M2.5 8.2V3.2a.7.7 0 0 1 .7-.7h5l5 5a.7.7 0 0 1 0 1l-4.3 4.3a.7.7 0 0 1-1 0z" /><circle cx="5.5" cy="5.5" r=".6" fill="currentColor" /></>,
  commit: <><path d="M1 8h4m6 0h4" /><circle cx="8" cy="8" r="3" /></>,
  links: <path d="M7 5H5.5a3 3 0 0 0 0 6H7M9 5h1.5a3 3 0 0 1 0 6H9M5.5 8h5" />,
  history: <><rect x="2.5" y="5" width="11" height="8" rx="1.5" /><path d="M5 5V3.7a.7.7 0 0 1 .7-.7h4.6a.7.7 0 0 1 .7.7V5" /></>,
  visibility: <><rect x="3" y="7" width="10" height="6.5" rx="1.5" /><path d="M5 7V5.2a3 3 0 0 1 6 0V7" /></>,
  recall: <><circle cx="7.2" cy="7.2" r="4.5" /><path d="M10.5 10.5L14 14" /></>,
};

// 문서 속성 한 줄(시안 property): 아이콘 + 이름 + 값.
export function PropertyRow({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt className={styles.key}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[icon]}</svg>
        {label}
      </dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}
