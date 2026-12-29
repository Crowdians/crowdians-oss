"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import s from "./DemoSteps.module.scss";

export type DemoStep = { label: string; progress: number };

export function DemoSteps({ label, steps, onSelect }: {
  label: string;
  steps: readonly DemoStep[];
  onSelect: (index: number) => void;
}) {
  const { t } = useLocale();
  return <div className={s.steps} role="group" aria-label={label}>
    {steps.map(({ label: name, progress }, index) =>
      <button key={name} type="button" className={s.step} aria-label={name + " · " + t("재생")}
        aria-current={progress > 0 && progress < 1 ? "step" : undefined} onClick={() => onSelect(index)}>
        {name}
        <span className={s.bar}><i style={{ transform: `scaleX(${progress})` }} /></span>
      </button>)}
  </div>;
}
