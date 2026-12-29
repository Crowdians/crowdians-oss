import Image from "next/image";
import styles from "./AuthHeader.module.scss";

export function AuthHeader({ title, description, descriptionSize = 14 }: { title: string; description?: string; descriptionSize?: 14 | 16 }) {
  return (
    <header className={styles.root}>
      <div className={styles.brand}>
        <Image src="/assets/auth/logo-mark.svg" alt="" width={48} height={48} />
        <span className={styles.brandName}>Crowdians</span>
      </div>
      <h1 className={styles.title}>{title}</h1>
      {description && <p className={descriptionSize === 16 ? styles.descriptionLg : styles.description}>{description}</p>}
    </header>
  );
}
