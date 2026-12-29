"use client";

import { StateIcon } from "../StateIcon/StateIcon";
import { useLocale } from "@/i18n/LocaleProvider";
import type { ReactNode } from "react";
import styles from "./ErrorState.module.scss";

export function ErrorState({ title = "문제가 발생했습니다", description, action, kind = "error" }: { kind?: "forbidden" | "missing" | "error"; title?: string; description?: string; action?: ReactNode }) {
  const { t: msg } = useLocale();
  return (
    <div role="alert" className={styles.root}>
      <StateIcon kind={kind} />
      <h2 className={styles.title}>{msg(title)}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {action}
    </div>
  );
}
