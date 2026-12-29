"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { InterestPicker } from "@/features/onboarding/components/InterestPicker/InterestPicker";
import { NicknameInput } from "@/features/onboarding/components/NicknameInput/NicknameInput";
import { INTEREST_LIMIT } from "@/features/onboarding/model/interests";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { NICKNAME_MIN, NICKNAME_MAX, isAtLeastMinAge, occupationOptions, OCCUPATIONS, OCCUPATION_MAX, occupationDisabled, toggleOccupation } from "@/features/onboarding/model/options";
import { Button } from "@/components/ui/Button/Button";
import type { Settings } from "../../api";
import styles from "./ProfileFields.module.scss";

export function ProfileFields({ initial, disabled, onSave }: {
  initial: Settings; disabled: boolean; onSave: (data: { initial: Settings; next: Settings; image?: File | null }) => void;
}) {
  const { t: msg, locale } = useLocale();
  const [name, setName] = useState(initial.nickname ?? "");
  const [occupations, setOccupations] = useState(initial.occupations);
  // 기존에 4개 이상 저장한 계정은 다른 프로필 항목만 바꿀 수 있다.
  const tooManyJobs = occupations.length > OCCUPATION_MAX && occupations.length !== initial.occupations.length;
  const [interests, setInterests] = useState(initial.interests);
  const tooManyInterests = interests.length > INTEREST_LIMIT && interests.length !== initial.interests.length;
  const [image, setImage] = useState<File | null>();
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");
  const previewUrl = useRef("");
  useEffect(() => () => { if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); }, []);
  function changeImage(file: File | null) {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = file ? URL.createObjectURL(file) : "";
    setPreview(previewUrl.current);
    setImage(file);
    setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nickname = name.trim() || null;
    const birth_date = String(form.get("birth")) || null;
    const length = [...(nickname ?? "")].length;
    if (nickname !== initial.nickname && (length < NICKNAME_MIN || length > NICKNAME_MAX)) return setError(msg("닉네임은 2~12자로 입력해 주세요."));
    if (birth_date !== initial.birth_date && (!birth_date || !isAtLeastMinAge(...birth_date.split("-").map(Number) as [number, number, number]))) return setError(msg("생년월일을 확인해 주세요. 만 14세 이상만 이용할 수 있어요."));
    if (tooManyJobs || tooManyInterests) return;
    setError("");
    onSave({ initial, next: { ...initial, nickname, birth_date, interests, occupations }, image });
  }

  return (
    <form id="settings-profile" onSubmit={submit}>
      <fieldset className={styles.profile} disabled={disabled}>

        <div className={styles.avatar}>
          {image && preview ? <Image unoptimized src={preview} alt={msg("선택한 이미지")} width={48} height={48} /> :
            image !== null && initial.image_id ? <Image unoptimized src={`/api/users/me/profile/image?v=${initial.image_id}`} width={48} height={48} alt={msg("프로필")} /> :
            <b>{initial.nickname?.[0] ?? msg("나")}</b>}
          <strong>{msg("프로필 이미지")}</strong>
          <input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size > 5242880 || !["image/png","image/jpeg","image/webp"].includes(file.type)) return setError(msg("5MB 이하의 PNG, JPEG, WebP 이미지를 선택해 주세요."));
            changeImage(file);
          }} />
          <Button variant="secondary" onClick={() => picker.current?.click()}>{msg("이미지 변경")}</Button>
          {(image || (initial.image_id && image !== null)) && <Button variant="ghost" onClick={() => changeImage(null)}>{msg("삭제")}</Button>}
        </div>
        <div className={styles.pair}>
          <NicknameInput className={styles.nickname} value={name} onChange={setName} />
          <label>{msg("생년월일")}<input type="date" name="birth" min="1900-01-01" defaultValue={initial.birth_date ?? ""} /></label>
        </div>
        <details>
          <summary>{msg("현재 하는 일 (선택 · 최대 3개)")}<span>{occupations.map((job) => occupationOptions.label(job, locale)).join(", ") || msg("직업 선택")}</span></summary>
          <div className={styles.options}>{OCCUPATIONS.map((job) => <label key={job}>
            <input
              type="checkbox"
              checked={occupations.includes(job)}
              disabled={occupationDisabled(occupations, job)}
              onChange={() => setOccupations((prev) => toggleOccupation(prev, job))}
            />
            {occupationOptions.label(job, locale)}
          </label>)}</div>
        </details>
        {tooManyJobs && <p role="alert">{msg("현재 하는 일을 변경하려면 3개 이하로 선택해 주세요.")}</p>}
        <InterestPicker value={interests} onChange={setInterests} disabled={disabled} />
        {tooManyInterests && <p role="alert">{msg("관심사를 변경하려면 10개 이하로 줄여 주세요.")}</p>}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </form>
  );
}
