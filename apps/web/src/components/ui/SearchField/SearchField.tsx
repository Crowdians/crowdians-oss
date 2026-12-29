import clsx from "clsx";
import type { InputHTMLAttributes } from "react";
import styles from "./SearchField.module.scss";

export function SearchField({ label, wrapperClassName, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string; wrapperClassName?: string }) {
  return (
    <label className={clsx(styles.root, wrapperClassName)}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-text)" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
        <circle cx="7.5" cy="7.5" r="5.5" />
        <path d="M11.5 11.5L14 14" stroke="var(--color-muted)" />
      </svg>
      <input type="search" role="searchbox" aria-label={label} className={styles.input} {...rest} />
    </label>
  );
}
