"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import styles from "./OAuthButtons.module.scss";

// 시안 순서(Google, GitHub, X). 경로의 제공자 이름은 BFF 콜백 경로와 같다.
// GitHub는 OAuth 키(GITHUB_CLIENT_ID/SECRET)가 설정돼야 동작한다.
const PROVIDERS = [
  { id: "google", label: "Google로 계속하기", signupLabel: "Google로 가입하기", icon: "/assets/auth/icon-google.png" },
  { id: "github", label: "GitHub로 계속하기", signupLabel: "GitHub로 가입하기", icon: "/assets/auth/icon-github.png" },
  { id: "twitter", label: "X로 계속하기", signupLabel: "X로 가입하기", icon: "/assets/auth/icon-x.png" },
] as const;

// 제공자 인증은 서버(BFF)가 처리하므로 전체 페이지 이동(<a>)으로 시작한다.
export function OAuthButtons({ showDivider = true, next, signup = false }: { showDivider?: boolean; next?: string; signup?: boolean }) {
  const { t: msg } = useLocale();
  return (
    <div className={styles.root}>
      {PROVIDERS.map(({ id, label, signupLabel, icon }) => (
        <a key={id} href={`/api/auth/login/${id}` + (next ? "?next=" + encodeURIComponent(next) : "")} className={styles.button}>
          <Image src={icon} alt="" width={16} height={16} />
          {msg(signup ? signupLabel : label)}
        </a>
      ))}
      {showDivider && <div className={styles.divider} role="separator"><span>{msg("또는 이메일로")}</span></div>}
    </div>
  );
}
