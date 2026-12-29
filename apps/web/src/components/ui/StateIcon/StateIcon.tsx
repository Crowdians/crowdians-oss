import styles from "./StateIcon.module.scss";

const paths = {
  empty: "M5 2H14L19 7V22H5ZM14 2V7H19M9 12H15M9 16H14",
  missing: "M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10 M15 15L21 21",
  forbidden: "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10",
  error: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M12 7V13M12 17V17.1",
};
export function StateIcon({ kind }: { kind: keyof typeof paths }) {
  return <span className={styles.icon} aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[kind]} />
    </svg>
  </span>;
}
