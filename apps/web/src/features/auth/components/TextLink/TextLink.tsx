import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./TextLink.module.scss";

export function TextLink({ tone = "strong", className, ...rest }: ComponentProps<typeof Link> & { tone?: "strong" | "muted" }) {
  return <Link {...rest} className={clsx(styles.link, styles[tone], className)} />;
}
