import clsx from "clsx";
import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import styles from "./StatusIcon.module.scss";

export function StatusIcon({ status, className }: { status: "success" | "expired" | "denied"; className?: string }) {
  return (
    <span className={clsx(styles.icon, styles[status], className)}>
      {status === "success" ? <Checkmark /> : (
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          {status === "expired" ? <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>
            : <path d="m7 7 10 10M17 7 7 17" />}
        </svg>
      )}
    </span>
  );
}
