import { StateIcon } from "../StateIcon/StateIcon";
import type { ReactNode } from "react";
import styles from "./EmptyState.module.scss";

export function EmptyState({ title, description, action, filtered }: { filtered?: boolean; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className={styles.root}>
      <StateIcon kind={filtered ? "missing" : "empty"} />
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {action}
    </div>
  );
}
