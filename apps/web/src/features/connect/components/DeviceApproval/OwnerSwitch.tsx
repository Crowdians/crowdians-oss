import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./OwnerSwitch.module.scss";

type Props = { account: string; busy: boolean; error?: string; onSwitch: () => void };

/** 저장소를 소유한 계정으로 바꿔 같은 요청을 이어 가도록 현재 계정과 전환 버튼을 보여 준다. */
export function OwnerSwitch({ account, busy, error, onSwitch }: Props) {
  const { t } = useLocale();
  return (
    <div className={styles.root}>
      <small>{t("현재 계정 · {0}", account)}</small>
      <Button size="lg" loading={busy} onClick={onSwitch}>{t("로그아웃하고 전환")}</Button>
      {error && <strong role="alert">{error}</strong>}
    </div>
  );
}
