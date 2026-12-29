"use client";

import { useId, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./BatchButton.module.scss";

type Props = ComponentProps<typeof Button> & { missing: number };

export function BatchButton({ missing, disabled, ...props }: Props) {
  const { t } = useLocale();
  const id = useId();
  const reason = t("유형을 선택하지 않은 후보가 {0}개 있어요.", missing);
  if (!missing) return <Button {...props} disabled={disabled} />;
  return (
    <span className={styles.wrapper} tabIndex={0} aria-describedby={id} role="group">
      <Button {...props} disabled />
      <span role="tooltip" id={id} className={styles.tooltip}>{reason}</span>
    </span>
  );
}
