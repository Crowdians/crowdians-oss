import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { useSession } from "../SessionProvider";
import { securityApi } from "../security-api";
import styles from "./Reauthenticate.module.scss";

export function requiresReauthentication(error: unknown) {
  return error instanceof AppError && error.status === 403 && error.code === "reauthentication_required";
}

const labels = { google: "Google", github: "GitHub", x: "X" };

// Never replay a user's destructive request after proof, even when verification succeeds.
export function Reauthenticate({ onClose, onBusyChange, forLogout = false }: {
  onClose: () => void;
  onBusyChange?: (busy: boolean) => void;
  forLogout?: boolean;
}) {
  const { hasPassword, providers } = useSession();
  const { t } = useLocale();
  const title = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { title.current?.focus(); }, []);
  async function verify(operation: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    onBusyChange?.(true);
    try {
      await operation();
    } catch (error) {
      const code = error instanceof AppError ? error.code : "";
      setMessage(code === "invalid_current_password" ? t("현재 비밀번호를 확인해 주세요.") :
        code === "rate_limited" ? t("시도 횟수를 초과했어요. 잠시 후 다시 시도해 주세요.") :
        t("본인 확인에 실패했어요. 다시 시도해 주세요."));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  function password(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const proof = String(new FormData(form).get("password"));
    form.reset();
    void verify(async () => { await securityApi.password(proof); setDone(true); });
  }
  return <div className={styles.panel}>
    <h3 ref={title} tabIndex={-1}>{done ? t("본인 확인을 마쳤어요.") : t("본인 확인이 필요해요")}</h3>
    {done ? <p role="status">{t("작업이 실행되지 않았어요. 대상을 다시 확인하고 진행해 주세요.")}</p> : <>
      <p>{forLogout
        ? t("본인 확인 후 10분 동안 다른 기기나 모든 기기에서 로그아웃할 수 있어요.")
        : t("마지막 인증 후 10분이 지났어요. 로그인한 계정으로 다시 확인해 주세요.")}</p>
      {hasPassword && <form onSubmit={password}>
        <label>{t("현재 비밀번호")}<input name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={busy} /></label>
        <Button type="submit" loading={busy}>{t("본인 확인")}</Button>
      </form>}
      {providers.map(provider => <Button key={provider} variant="secondary" disabled={busy}
        onClick={() => void verify(() => securityApi.social(provider))}>{t("{0} 계정으로 확인", labels[provider])}</Button>)}
      {message && <p role="alert">{message}</p>}
    </>}
    <Button variant="ghost" disabled={busy} onClick={onClose}>{done ? t("돌아가기") : t("취소")}</Button>
  </div>;
}

export function ReauthResult({ section = null }: { section?: "account" | "usage" | null }) {
  const { t } = useLocale();
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("settings") !== section) return;
    const value = url.searchParams.get("reauth");
    if (value !== "complete" && value !== "failed") return;
    setResult(value);
    url.searchParams.delete("reauth");
    window.history.replaceState(null, "", url);
  }, [section]);
  if (!result) return null;
  return result === "complete" ? <p role="status">{t("본인 확인을 마쳤어요.")} {t("작업이 실행되지 않았어요. 대상을 다시 확인하고 진행해 주세요.")}</p>
    : <p role="alert">{t("본인 확인에 실패했어요. 다시 시도해 주세요.")}</p>;
}
