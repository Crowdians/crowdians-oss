import clsx from "clsx";
import type { ComponentProps } from "react";
import styles from "./PanelButton.module.scss";

type Props = Omit<ComponentProps<"button">, "type" | "title" | "aria-label"> & {
  label: string;
  /** 화면 오른쪽 끝에 있는 버튼은 "end"로 맞춰 툴팁이 밖으로 나가지 않게 한다. */
  tooltipAlign?: "start" | "end";
};

/** 아이콘만 보이고 이름은 툴팁으로 알려 주는 문서 도구·패널 버튼. */
export function PanelButton({ label, tooltipAlign = "start", className, children, ...props }: Props) {
  return (
    <button {...props} type="button" aria-label={label} className={clsx(styles.button, className)}>
      {children}
      <span aria-hidden="true" className={styles.tooltip} data-align={tooltipAlign}>{label}</span>
    </button>
  );
}
