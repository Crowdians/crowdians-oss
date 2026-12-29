"use client";

import { CountedInput } from "@/components/ui/Input/CountedInput";
import { useLocale } from "@/i18n/LocaleProvider";
import { NICKNAME_MAX } from "../../model/options";

type Props = {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
};

export function NicknameInput(props: Props) {
  const { t } = useLocale();
  return (
    <CountedInput
      {...props}
      label={t("닉네임")}
      name="nickname"
      autoComplete="nickname"
      limit={NICKNAME_MAX}
    />
  );
}
