"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "@/i18n/LocaleProvider";
import { useSession } from "@/features/session/SessionProvider";
import { loadConsent, updateConsent, type AccountChoice } from "./api";
import { ConsentItems, ConsentNote } from "./ConsentItems";
import { noticeReady } from "./notice";
import styles from "./AccountConsent.module.scss";

export function AccountConsent() {
  const { id } = useSession();
  const ko = useLocale().locale === "ko";
  const client = useQueryClient();
  const queryKey = ["analytics-consent", id];
  const query = useQuery({ queryKey, queryFn: loadConsent, gcTime: 0 });
  const save = useMutation({
    networkMode: "always",
    mutationFn: async (change: Partial<AccountChoice>) => {
      try {
        return await updateConsent(change);
      } catch (error) {
        // 응답만 받지 못했을 수 있어 실제 저장된 상태를 다시 보여 주고, 바꾼 값이 저장됐으면 성공으로 본다.
        const saved = await loadConsent().catch(() => null);
        if (!saved) throw error;
        client.setQueryData(queryKey, saved);
        const applied = { ...saved, ...change };
        if (applied.collection !== saved.collection || applied.transfer !== saved.transfer) throw error;
        return saved;
      }
    },
    onSuccess: data => { client.setQueryData(queryKey, data); },
  });
  if (query.isError) return <button type="button" onClick={() => query.refetch()}>{ko ? "분석 설정 다시 불러오기" : "Reload analytics settings"}</button>;
  if (!query.data || (!noticeReady && !query.data.collection && !query.data.transfer)) return null;
  return <>
    <fieldset className={styles.fields}>
      <legend>{ko ? "계정 이용 통계" : "Account usage statistics"}</legend>
      <ConsentItems scope="account" disabled={query.isFetching || save.isPending} value={{ collection: query.data.collection, transfer: query.data.transfer }} onChange={(choice, changed) => save.mutate({ [changed]: choice[changed] })} />
      <ConsentNote />
    </fieldset>
    {save.isError && <p role="alert">{ko ? "동의 설정을 저장하지 못했습니다. 다시 시도해 주세요." : "Could not save consent. Please retry."}</p>}
  </>;
}
