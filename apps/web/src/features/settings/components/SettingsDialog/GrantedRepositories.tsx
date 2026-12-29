import { DocumentPopover } from "@/features/documents/components/DocumentPopover/DocumentPopover";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./GrantedRepositories.module.scss";

// 연결에 허용한 저장소. 닫힌 상태에서도 이름을 보여 주고, 목록은 아래 내용을 밀지 않고 위에 띄운다.
export function GrantedRepositories({ names }: { names: string[] }) {
  const { t } = useLocale();
  const summary = names.length > 1 ? t("{0} 외 {1}개", names[0], names.length - 1) : names[0];
  return (
    <DocumentPopover placement="bottom-start" label={t("허용한 저장소") + " · " + summary}
      className={styles.trigger} panelClassName={styles.panel} trigger={<>
      <span>{summary}</span>
      <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </>}>
      {() => <ul className={styles.list}>{names.map((name, index) => <li key={index}>{name}</li>)}</ul>}
    </DocumentPopover>
  );
}
