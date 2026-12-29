import clsx from "clsx";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import styles from "./Input.module.scss";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  /** 입력창 오른쪽 안쪽에 놓이는 요소(예: 비밀번호 표시 토글). */
  endAdornment?: ReactNode;
};

export function Input({ label, error, endAdornment, className, id, ...rest }: InputProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const errorId = `${inputId}-error`;
  return (
    <div className={clsx(styles.field, className)}>
      {label && <label htmlFor={inputId} className={styles.label}>{label}</label>}
      <div className={styles.control}>
        <input
          {...rest}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={clsx(styles.input, error && styles.invalid, endAdornment && styles.withEnd)}
        />
        {endAdornment && <span className={styles.end}>{endAdornment}</span>}
      </div>
      {error && <p id={errorId} role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
