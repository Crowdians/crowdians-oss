import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { useSession } from "../SessionProvider";
import { securityApi } from "../security-api";
import styles from "./LoginNotice.module.scss";

export function LoginNotice({ onReview }: { onReview: () => void }) {
  const { id } = useSession();
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const queryKey = [id, "session-notice"];
  const notice = useQuery({ queryKey, queryFn: securityApi.notice, refetchInterval: 60_000, gcTime: 0 });
  const acknowledge = useMutation({
    mutationFn: securityApi.acknowledge,
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const device = notice.data;
  if (!device) return null;
  return <aside className={styles.notice} aria-label={t("새 로그인 알림")}>
    <div role="alert">
      <strong>{t("새 브라우저에서 로그인했어요.")}</strong>
      <p>{device.device || t("알 수 없는 브라우저")} · {new Date(device.createdAt).toLocaleString(locale)}</p>
      <p>{t("본인이 아니라면 로그인한 기기를 확인하고 로그아웃해 주세요.")}</p>
    </div>
    {acknowledge.isError && <p role="alert">{t("요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요")}</p>}
    <div className={styles.actions}>
      <Button size="sm" variant="secondary" loading={acknowledge.isPending} onClick={() => acknowledge.mutate(device.id)}>{t("확인했어요")}</Button>
      <Button size="sm" onClick={onReview}>{t("기기 확인")}</Button>
    </div>
  </aside>;
}
