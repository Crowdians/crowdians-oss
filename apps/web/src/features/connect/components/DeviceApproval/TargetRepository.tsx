import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./TargetRepository.module.scss";

/** CLI가 연결하려는 저장소와, 지금 고른 접근 범위에 그 저장소가 들어 있는지 보여 준다. */
export function TargetRepository({ name, included }: { name: string; included: boolean }) {
  const { t } = useLocale();
  return (
    <div className={styles.target}>
      <span className={styles.name}>
        <small>{t("연결할 저장소")}</small>
        <strong>{name}</strong>
      </span>
      <span className={styles.state} data-included={included} role="status">{t(included ? "포함됨" : "포함되지 않음")}</span>
    </div>
  );
}
