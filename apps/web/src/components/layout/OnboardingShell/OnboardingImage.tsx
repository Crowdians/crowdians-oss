import Image from "next/image";
import styles from "./OnboardingImage.module.scss";

export function OnboardingImage({ src, width, height }: { src: string; width: number; height: number }) {
  return (
    <div className={styles.root} aria-hidden="true">
      <Image src={src} alt="" width={width} height={height} priority />
    </div>
  );
}
