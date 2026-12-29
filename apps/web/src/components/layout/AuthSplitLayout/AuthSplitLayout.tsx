import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./AuthSplitLayout.module.scss";

// 왼쪽 폼 영역(713) + 오른쪽 일러스트(727). Pixso 로그인·가입·이메일 인증 공통 틀.
export function AuthSplitLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.root}>
      <main className={styles.panel}>{children}</main>
      <aside className={styles.illustration} aria-hidden="true">
        <Image src="/assets/auth/auth-illustration.png" alt="" width={727} height={900} priority />
      </aside>
    </div>
  );
}
