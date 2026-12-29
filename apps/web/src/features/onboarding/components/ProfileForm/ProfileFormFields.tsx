"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Chip } from "@/components/ui/Chip/Chip";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { messages } from "@/constants/messages";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Profile } from "../../api";
import { birthDateError } from "../../model/birth-date";
import { NICKNAME_MAX, NICKNAME_MIN, OCCUPATIONS, occupationDisabled, toggleOccupation, occupationOptions, latestBirthYear } from "../../model/options";
import { NicknameInput } from "../NicknameInput/NicknameInput";
import { ProfilePhoto } from "./ProfilePhoto";
import shared from "../OnboardingForm.module.scss";
import styles from "./ProfileForm.module.scss";

const MONTH_OPTIONS: SelectOption[] = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}월`, shortLabel: String(i + 1) }));

const BIRTH_YEAR_FLOOR = 1900;
// 만 14세 미만이 되는 연도는 선택지에서 아예 뺀다.
const YEAR_OPTIONS: SelectOption[] = Array.from({ length: latestBirthYear() - BIRTH_YEAR_FLOOR + 1 }, (_, i) => {
  const year = String(latestBirthYear() - i);
  return { value: year, label: `${year}년`, shortLabel: year };
});

type Props = {
  title: string;
  initial?: { nickname: string; birthDate: string; occupations: string[]; photoSrc?: string };
  disabled: boolean;
  serverNicknameError?: string;
  onNicknameChange?: () => void;
  /** `avatar` is undefined when untouched and null when removed. Called only with valid values. */
  onSubmit: (profile: Profile) => void;
  onAttempt?: () => void;
  /** Receives whether a photo is still being processed. */
  actions: (readingPhoto: boolean) => ReactNode;
  children?: ReactNode;
};

/** Fields and client validation shared by sign-up and by editing an existing profile. */
export function ProfileFormFields({ title, initial, disabled, serverNicknameError, onNicknameChange, onSubmit, onAttempt, actions, children }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const [initialYear = "", initialMonth = "", initialDay = ""] = (initial?.birthDate ?? "").split("-").map((part) => part.replace(/^0+/, ""));
  const [avatar, setAvatar] = useState<File | null>();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [nickname, setNickname] = useState(initial?.nickname ?? "");
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [day, setDay] = useState(initialDay);
  const [occupations, setOccupations] = useState<string[]>(initial?.occupations ?? []);
  const [nicknameError, setNicknameError] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  const birthError = birthDateError(year, month, day);
  const visibleError = submitted ? birthError : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = nickname.trim();
    const length = [...trimmed].length;
    const nameError = length === 0 ? msg(messages.profile.nicknameRequired) : length < NICKNAME_MIN || length > NICKNAME_MAX ? msg(messages.profile.nicknameLength) : undefined;
    setNicknameError(nameError);
    setSubmitted(true);
    onAttempt?.();
    if (nameError || birthError || readingPhoto || disabled) return;
    onSubmit({ nickname: trimmed, birth: { year: Number(year), month: Number(month), day: Number(day) }, occupations, avatar });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className={shared.header}>
        <h1 className={shared.title}>{title}</h1>
        <p className={shared.subtitle}>{msg("다른 사용자들에게 보여질 이름과 사진을 등록합니다")}</p>
      </div>
      <div className={shared.fields}>
        <ProfilePhoto savedSrc={initial?.photoSrc} onChange={setAvatar} disabled={disabled} onReading={setReadingPhoto} />

        <NicknameInput
          className={shared.narrow}
          value={nickname}
          disabled={disabled}
          error={nicknameError ?? serverNicknameError}
          placeholder={msg(messages.profile.nicknamePlaceholder)}
          onChange={(value) => {
            setNickname(value);
            setNicknameError(undefined);
            onNicknameChange?.();
          }}
        />

        <fieldset className={styles.birth} aria-describedby={visibleError ? "birth-note birth-error" : "birth-note"}>
          <legend className={shared.label}>{msg("생년월일")} <span className={styles.required}>{msg("(필수)")}</span></legend>
          <p id="birth-note" className={styles.birthNote}>{msg("만 14세 이상인지 확인하는 데만 사용하며, 다른 사람에게 공개되지 않아요.")}</p>
          <div className={styles.row}>
            <Select className={styles.select} options={YEAR_OPTIONS.map((o) => ({ ...o, label: lang === "en" ? o.value : o.label }))} value={year} onChange={setYear} placeholder={msg("연도")} aria-label={msg("출생 연도")} invalid={visibleError?.year} disabled={disabled} />
            <span className={styles.unit}>{msg("년")}</span>
            <Select className={styles.select} options={MONTH_OPTIONS.map((o) => ({ ...o, label: lang === "en" ? o.value : o.label }))} value={month} onChange={setMonth} placeholder={msg("월")} aria-label={msg("출생 월")} invalid={visibleError?.month} disabled={disabled} />
            <span className={styles.unit}>{lang === "en" ? "" : msg("월")}</span>
            <input className={styles.cell} inputMode="numeric" maxLength={2} placeholder="15" required disabled={disabled} aria-label={msg("출생 일")} aria-invalid={visibleError?.day || undefined} aria-describedby={visibleError?.day ? "birth-error" : undefined} value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, ""))} />
            <span className={styles.unit}>{lang === "en" ? "" : msg("일")}</span>
          </div>
          {visibleError && <p id="birth-error" role="alert" className={styles.birthError}>{msg(visibleError.message)}</p>}
        </fieldset>

        <div className={shared.group} role="group" aria-labelledby="occupation-label">
          <span id="occupation-label" className={shared.label}>{msg("현재 하는 일 (선택 · 최대 3개)")}</span>
          <div className={shared.chips}>
            {OCCUPATIONS.map((name) => (
              <Chip
                key={name}
                selected={occupations.includes(name)}
                disabled={disabled || occupationDisabled(occupations, name)}
                onToggle={() => setOccupations((prev) => toggleOccupation(prev, name))}
              >
                {occupationOptions.label(name, lang)}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <div className={shared.actions}>{actions(readingPhoto)}</div>
      {children}
    </form>
  );
}
