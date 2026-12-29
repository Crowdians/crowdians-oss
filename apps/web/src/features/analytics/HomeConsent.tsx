"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Toast } from "@/components/ui/Toast/Toast";
import { useSession } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { ConsentPrompt } from "./ConsentPrompt";
import { loadConsent, saveInitialConsent } from "./api";
import { noticeReady } from "./notice";

export function HomeConsent() {
  const { id } = useSession();
  return noticeReady ? <FirstVisit key={id} id={id} /> : null;
}

function FirstVisit({ id }: { id: string }) {
  const ko = useLocale().locale === "ko";
  const client = useQueryClient();
  const queryKey = ["analytics-consent", id];
  const query = useQuery({ queryKey, queryFn: loadConsent, gcTime: 0 });
  const [closed, setClosed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const save = useMutation({
    networkMode: "always",
    mutationFn: saveInitialConsent,
    onSuccess: data => { client.setQueryData(queryKey, data); setClosed(true); },
  });
  if (closed || !query.data || query.data.decided) return null;
  if (retrying && save.isPending) return null;
  if (save.isError) return <Toast onClose={() => setClosed(true)} action={
    <button type="button" onClick={() => {
      setRetrying(true);
      save.mutate(save.variables);
    }}>{ko ? "다시 시도" : "Retry"}</button>
  }>
    {ko ? "분석 설정을 저장하지 못했습니다. 다음 홈 방문에 다시 묻습니다." :
      "Could not save analytics preferences. We’ll ask again on your next home visit."}
  </Toast>;
  return <ConsentPrompt scope="account" pending={save.isPending} onSave={save.mutate} />;
}
