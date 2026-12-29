import { useId } from "react";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./RecordingChoice.module.scss";

type Props = {
  options: SelectOption[];
  /** null is standard mode. An empty string means a destination is still required. */
  target: string | null;
  onChange: (value: string | null) => void;
  disabled: boolean;
};

export function RecordingChoice({ options, target, onChange, disabled }: Props) {
  const { t } = useLocale();
  const group = useId();
  return (
    <fieldset className={styles.choice} disabled={disabled}>
      <legend>{t("기록 방식")}</legend>
      <div className={styles.box}>
        <label>
          <input type="radio" name={group} checked={target === null} onChange={() => onChange(null)} />
          {t("기본 기록")}
        </label>
        <label>
          <input type="radio" name={group} disabled={!options.length} checked={target !== null}
            onChange={() => onChange(options.length === 1 ? options[0]!.value : "")} />
          {t("간편 기록")}
        </label>
        {target !== null && (
          <div className={styles.destination}>
            <small>{t("추가 확인 없이 요약을 기본 저장소의 검토함에 보내요.")}</small>
            <strong>{t("기본 저장소")}</strong>
            <Select aria-label={t("기본 저장소")} value={target} options={options}
              disabled={disabled || !options.length} placeholder={t("저장소 선택")} onChange={onChange} />
            {!target && <small>{t("간편 기록에 사용할 저장소를 한 곳 골라 주세요.")}</small>}
          </div>
        )}
      </div>
    </fieldset>
  );
}
