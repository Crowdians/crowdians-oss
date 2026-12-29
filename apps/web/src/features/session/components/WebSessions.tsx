import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useSession } from "../SessionProvider";
import { securityApi } from "../security-api";
import { Reauthenticate, requiresReauthentication } from "./Reauthenticate";
import styles from "./WebSessions.module.scss";

export function WebSessions({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const { id } = useSession();
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState<string>();
  const sessions = useQuery({ queryKey: [id, "web-sessions"], queryFn: securityApi.sessions, gcTime: 0 });
  const revoke = useMutation({
    mutationFn: securityApi.revoke,
    onMutate: () => onBusyChange(true),
    onSuccess: () => setConfirm(undefined),
    onSettled: async () => {
      try {
        await Promise.all(["web-sessions", "session-notice"].map(key => client.invalidateQueries({ queryKey: [id, key] })));
      } finally { onBusyChange(false); }
    },
  });
  const format = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  if (requiresReauthentication(revoke.error)) {
    return <Reauthenticate forLogout onBusyChange={onBusyChange} onClose={() => {
      setConfirm(undefined);
      revoke.reset();
    }} />;
  }

  return <section className={styles.sessions} aria-label={t("로그인한 기기")}>
    <h3>{t("로그인한 기기")}</h3>
    <p>{t("24시간 동안 활동이 없으면 자동으로 로그아웃돼요.")}</p>
    {sessions.isPending ? <Skeleton rows={2} /> : sessions.isError ?
      <QueryError error={sessions.error} retry={() => sessions.refetch()} /> :
      <ul>{sessions.data.map(item => {
        const label = item.device || t("알 수 없는 브라우저");
        return <li key={item.id}>
          <div>
            <strong>{label}</strong>
            {item.current && <span className={styles.here}>{t("현재 기기")}</span>}
            <small>{t("최근 활동 {0}", format(item.lastActiveAt))}</small>
            <small>{t("로그인 {0}", format(item.createdAt))}</small>
          </div>
          {!item.current && (confirm === item.id ? <div className={styles.actions}>
            <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => { setConfirm(undefined); revoke.reset(); }}>{t("취소")}</Button>
            <Button size="sm" variant="danger" loading={revoke.isPending} onClick={() => revoke.mutate(item.id)}>{t("로그아웃 확인")}</Button>
          </div> : <Button size="sm" variant="secondary" disabled={revoke.isPending}
            aria-label={t("{0} 로그아웃", label)} onClick={() => { revoke.reset(); setConfirm(item.id); }}>{t("로그아웃")}</Button>)}
        </li>;
      })}</ul>}
    {revoke.isError && <p role="alert">{t("기기를 로그아웃하지 못했어요. 목록을 확인해 주세요.")}</p>}
    {revoke.isSuccess && <p role="status">{t("선택한 기기에서 로그아웃했어요.")}</p>}
  </section>;
}
