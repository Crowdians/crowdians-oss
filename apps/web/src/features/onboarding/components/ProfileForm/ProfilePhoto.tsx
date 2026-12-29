import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { photoErrors, photoTypes, preparePhoto } from "../../model/profile-photo";
import Image from "next/image";
import styles from "./ProfilePhoto.module.scss";

function ProfilePlaceholder() {
  return (
    <div className={styles.placeholder} aria-hidden="true">
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="18" cy="12" r="6" />
        <path d="M6 30c0-5 5-8 12-8s12 3 12 8" />
      </svg>
    </div>
  );
}

type Props = {
  /** Photo that is already saved. */
  savedSrc?: string;
  onChange: (photo: File | null) => void;
  disabled: boolean;
  onReading: (value: boolean) => void;
};

export function ProfilePhoto({ savedSrc, onChange, disabled, onReading }: Props) {
  const { t: msg } = useLocale();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<string>();
  const [removed, setRemoved] = useState(false);
  const shown = preview ?? (removed ? undefined : savedSrc);
  const [error, setError] = useState<string>();
  const [reading, setReading] = useState(false);
  const locked = disabled || reading;

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function select(file: File) {
    setError(undefined);
    setReading(true);
    onReading(true);
    try {
      const result = await preparePhoto(file);
      if (!result.photo) {
        setError(result.error);
        return;
      }
      setPreview(URL.createObjectURL(result.photo));
      onChange(result.photo);
    } catch {
      setError(photoErrors.processing);
    } finally {
      setReading(false);
      onReading(false);
    }
  }

  return (
    <div className={styles.root} aria-busy={reading}>
      <input ref={input} type="file" hidden disabled={locked} accept={photoTypes.join(",")} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void select(file);
      }} />
      <div className={styles.row}>
        {shown ? (
          <Image unoptimized src={shown} width={72} height={72} className={styles.preview} alt={msg(preview ? "선택한 프로필 이미지" : "프로필")} />
        ) : <ProfilePlaceholder />}
        <div ref={controls} className={styles.controls}>
          <Button className={styles.upload} aria-describedby={error ? errorId : undefined} variant="secondary" disabled={locked} onClick={() => input.current?.click()}>
            {shown ? msg("사진 변경") : msg("이미지 업로드")}
          </Button>
          {error && <p id={errorId} className={styles.error} role="alert">{msg(error)}</p>}
          {shown ? (
            <Button variant="ghost" className={styles.remove} disabled={locked} onClick={() => {
              setPreview(undefined);
              setRemoved(true);
              onChange(null);
              setError(undefined);
              controls.current?.querySelector("button")?.focus();
            }}>{msg("삭제")}</Button>
          ) : !error && <span>{msg("PNG, JPG, WebP · 최대 5MB")}</span>}
        </div>
      </div>
    </div>
  );
}
