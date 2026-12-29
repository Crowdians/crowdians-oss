import styles from "./RepoAvatar.module.scss";

// 저장소 이름의 첫 글자를 검은 사각형에 담은 아바타(시안 span.bd).
export function RepoAvatar({ name, size }: { name: string; size: 24 | 32 }) {
  return <span className={size === 24 ? styles.small : styles.large} aria-hidden="true">{[...name][0] ?? ""}</span>;
}
