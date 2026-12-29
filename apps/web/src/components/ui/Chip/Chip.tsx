import clsx from "clsx";
import type { ButtonHTMLAttributes } from "react";
import styles from "./Chip.module.scss";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & {
  selected?: boolean;
  onToggle?: () => void;
};

// 토글 칩(직업·관심사 선택). 선택 상태는 aria-pressed로 노출한다.
export function Chip({ selected = false, onToggle, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={selected}
      onClick={onToggle}
      className={clsx(styles.chip, selected && styles.selected, className)}
    >
      {children}
    </button>
  );
}
