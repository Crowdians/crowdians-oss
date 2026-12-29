import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { messages } from "@/constants/messages";
import { useSession } from "@/features/session/SessionProvider";
import { WebSessions } from "@/features/session/components/WebSessions";
import { Reauthenticate, ReauthResult, requiresReauthentication } from "@/features/session/components/Reauthenticate";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { changePassword } from "../../api";
import { useSignOut } from "../../use-sign-out";
import styles from "./AccountPanel.module.scss";
import shared from "./SettingsDialog.module.scss";

export function AccountPanel({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const { id, email, providers, hasPassword } = useSession();
  const client = useQueryClient();
  const { t } = useLocale();
  const [action, setAction] = useState<"all" | "withdraw" | "password" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const signOut = useSignOut();
  const labels = { google: "Google", github: "GitHub", x: "X" };
  function back() { setAction(null); setError(""); signOut.reset(); }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get("next") !== form.get("confirm")) return setError(t("새 비밀번호가 일치하지 않아요."));
    setSaving(true);
    onBusyChange(true);
    try {
      await changePassword(String(form.get("current")), String(form.get("next")));
      await Promise.all(["web-sessions", "session-notice", "connections"].map(key =>
        client.invalidateQueries({ queryKey: [id, key] }),
      ));
      setChanged(true);
      back();
    } catch (cause) {
      const code = cause instanceof AppError ? cause.code : "";
      setError(code === "invalid_current_password" ? t("현재 비밀번호를 확인해 주세요.") :
        code === "password_blocked" ? t(messages.auth.passwordBlocked) :
        code === "rate_limited" ? t("시도 횟수를 초과했어요. 잠시 후 다시 시도해 주세요.") :
        code === "password_unavailable" ? t("이메일 가입자만 비밀번호를 변경할 수 있어요.") : t("비밀번호를 변경하지 못했어요."));
    } finally { setSaving(false); onBusyChange(false); }
  }

  if (action === "password") return <form onSubmit={submit} className={styles.password}>
    <h3>{t("비밀번호 변경")}</h3>
    <p>{t("현재 브라우저만 로그인 상태로 남고 모든 CLI·MCP 연결이 해제돼요.")}</p>
    <label>{t("현재 비밀번호")}<input type="password" name="current" autoComplete="current-password" required /></label>
    <label>{t("새 비밀번호 (8~256자)")}<input type="password" name="next" autoComplete="new-password" minLength={8} maxLength={256} required /></label>
    <label>{t("새 비밀번호 확인")}<input type="password" name="confirm" autoComplete="new-password" minLength={8} maxLength={256} required /></label>
    {error && <p role="alert">{error}</p>}
    <div className={styles.actions}><Button variant="secondary" disabled={saving} onClick={back}>{t("취소")}</Button><Button type="submit" loading={saving}>{t("비밀번호 변경")}</Button></div>
  </form>;

  if ((action === "withdraw" || action === "all") && requiresReauthentication(signOut.error)) {
    return <Reauthenticate forLogout={action === "all"} onBusyChange={onBusyChange} onClose={back} />;
  }

  if (action) return <div className={styles.confirm}>
    {action === "withdraw" ? <>
      <h3>{t("정말 탈퇴하시겠어요?")}</h3>
      <p>{t("계정은 즉시 비활성화돼요.")}<br />{t("모든 기기에서 로그아웃되고 연결된 에이전트도 해제돼요.")}<br />{t("데이터는 30일 후 영구 삭제돼요.")}</p>
      <strong>{t("30일 이내에도 계정을 복구할 수 없어요.")}</strong>
    </> : <>
      <h3>{t("모든 기기에서 로그아웃할까요?")}</h3>
      <p>{t("현재 기기를 포함한 모든 웹 세션이 종료돼요. 에이전트 연결은 유지돼요.")}</p>
    </>}
    {signOut.isError && <p role="alert">{t("요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요")}</p>}
    <div className={styles.actions}>
      <Button variant="secondary" disabled={signOut.isPending} onClick={back}>{t("취소")}</Button>
      <Button variant={action === "withdraw" ? "danger" : "primary"} loading={signOut.isPending} onClick={() => { onBusyChange(true); signOut.mutate(action, { onSettled: () => onBusyChange(false) }); }}>
        {action === "withdraw" ? t("회원 탈퇴") : t("전체 로그아웃")}
      </Button>
    </div>
  </div>;

  return <>
    <ReauthResult section="account" />
    <div className={shared.row}><span>{t("로그인 이메일")}<small>{t("이메일로 로그인할 때 사용해요.")}</small></span><span>{email ?? t("등록된 이메일 없음")}</span></div>
    <div className={shared.row}><span>{t("로그인 방식")}<small>{t("계정에 연결된 로그인 방식이에요.")}</small></span>
      <span>{[...(hasPassword ? [t("이메일")] : []), ...providers.map((p) => labels[p])].join(" · ") || "—"}</span></div>
    {hasPassword && <div className={shared.row}>
      <span>{t("비밀번호")}<small>{t("현재 브라우저만 로그인 상태로 남고 모든 CLI·MCP 연결이 해제돼요.")}</small></span>
      <Button variant="secondary" onClick={() => { setChanged(false); setAction("password"); }}>{t("비밀번호 변경")}</Button>
    </div>}
    {changed && <p role="status">{t("비밀번호를 변경했어요.")}</p>}
    <WebSessions onBusyChange={onBusyChange} />
    <div className={shared.row}>
      <span>{t("모든 기기에서 로그아웃")}<small>{t("현재 기기를 포함한 모든 웹 세션을 종료해요.")}</small></span>
      <Button variant="secondary" onClick={() => setAction("all")}>{t("전체 로그아웃")}</Button>
    </div>
    <div className={styles.danger}><span>{t("위험 영역")}<small>{t("탈퇴하면 계정을 복구할 수 없어요.")}</small></span>
      <button onClick={() => setAction("withdraw")}>{t("회원 탈퇴")}</button>
    </div>
  </>;
}
