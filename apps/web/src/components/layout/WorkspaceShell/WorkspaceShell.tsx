import type { ReactNode } from "react";
import { useToastArea } from "@/features/inbox/components/RegistrationToast";
import styles from "./WorkspaceShell.module.scss";

type Props = { nav: ReactNode; meta?: ReactNode; children: ReactNode };

// 레일(nav) + 본문(+ 선택적 오른쪽 패널).
export function WorkspaceShell({ nav, meta, children }: Props) {
  return (
    <div className={styles.root}>
      {nav}
      <main ref={useToastArea()} className={styles.main}>{children}</main>
      {meta && <aside className={styles.meta}>{meta}</aside>}
    </div>
  );
}
