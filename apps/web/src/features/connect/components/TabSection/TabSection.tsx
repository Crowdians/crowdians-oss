import type { ReactNode } from "react";
import styles from "./TabSection.module.scss";

export function TabSection({ step, title, description, children }: { step?: number; title: string; description: string; children: ReactNode }) {
  return (
    <section className={styles.root} data-numbered={step !== undefined}>
      <h2 className={styles.title}>{step !== undefined && <span className={styles.step} aria-hidden="true">{step}</span>}{title}</h2>
      <p className={styles.description}>{description}</p>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

export function Block({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <div className={styles.block}>
      <h3 className={styles.blockTitle}>{title}</h3>
      {help && <p className={styles.help}>{help}</p>}
      {children}
    </div>
  );
}

export function Hint({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className={styles.hint}>
      <p className={styles.hintTitle}>{title}</p>
      {lines.map((l) => <p key={l} className={styles.hintLine}>“{l}”</p>)}
    </div>
  );
}
