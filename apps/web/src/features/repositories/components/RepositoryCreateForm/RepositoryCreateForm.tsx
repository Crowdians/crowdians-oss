"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CountedInput } from "@/components/ui/Input/CountedInput";
import { AppError } from "@/lib/http/app-error";
import { messages } from "@/constants/messages";
import { useCreateRepository } from "../../hooks/use-repositories";
import type { RepositorySummary } from "../../model/types";
import styles from "./RepositoryCreateForm.module.scss";

const publicDisabledMessage = "공개 저장소는 아직 지원하지 않아요.";

type Props = {
  modal?: boolean;
  /** 폼 위에 놓는 안내(온보딩 제목 등). */
  intro?: ReactNode;
  onCreated: (repository: RepositorySummary) => void;
  onBusyChange?: (busy: boolean) => void;
  onCancel?: () => void;
};

// 온보딩 3단계와 "새 저장소 생성"이 함께 쓰는 폼.
export function RepositoryCreateForm({ modal, intro, onCreated, onCancel, onBusyChange }: Props) {
  const { t: msg } = useLocale();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const create = useCreateRepository();
  const createError = create.error instanceof AppError && create.error.code === "public_repository_disabled"
    ? publicDisabledMessage
    : messages.repository.createFailed;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || create.isPending) return;
    onBusyChange?.(true);
    create.mutate({ name: trimmed, description: description.trim() }, {
      onSuccess: onCreated,
      onSettled: () => onBusyChange?.(false),
    });
  }

  return (
    <form className={modal ? styles.modal : undefined} onSubmit={handleSubmit} noValidate>
      {intro}
      <div className={styles.fields}>
        {!modal && <h2 className={styles.heading}>{msg("새 저장소")}</h2>}
        <CountedInput
          className={modal ? undefined : styles.narrow}
          label={msg("저장소 이름")}
          value={name}
          placeholder={msg("아이디어 저장소")}
          limit={50}
          onChange={setName}
        />
        <CountedInput
          label={msg("설명 (선택)")}
          value={description}
          placeholder={msg("무엇을 다루는 저장소인가요?")}
          multiline
          limit={300}
          onChange={setDescription}
        />
        <p className={styles.visibility}>{msg("나만 볼 수 있는 저장소로 만들어져요.")}</p>
      </div>
      {create.isError && <p role="alert" className={styles.error}>{msg(createError)}</p>}
      <div className={styles.actions}>
        {onCancel && <Button type="button" variant="secondary" size="md" onClick={onCancel}>{msg("취소")}</Button>}
        <Button type="submit" size="md" loading={create.isPending} disabled={!name.trim()}>{msg("만들기")}</Button>
      </div>
    </form>
  );
}
