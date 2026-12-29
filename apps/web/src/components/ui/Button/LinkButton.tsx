import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./Button.module.scss";

// 이동하는 버튼(링크 의미 유지). 모양은 Button과 같다.
export function LinkButton({ variant = "primary", size = "md", className, ...rest }: ComponentProps<typeof Link> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "lg" }) {
  return <Link {...rest} className={clsx(styles.button, styles[variant], styles[size], className)} />;
}
