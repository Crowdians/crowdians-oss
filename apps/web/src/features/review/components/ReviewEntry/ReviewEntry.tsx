"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { ErrorState } from "@/components/ui/ErrorState/ErrorState";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { inboxApi } from "@/features/inbox/api";
import { useSession } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { isSubmissionId } from "@/lib/session-path";
import { queryKeys } from "@/lib/query/keys";

type Props = { submissionId?: string | string[] };

export function ReviewEntry({ submissionId }: Props) {
  const { t } = useLocale();
  const user = useSession();
  const client = useQueryClient();
  const router = useRouter();
  const id = isSubmissionId(submissionId) ? submissionId : "";
  const lookup = useQuery({
    queryKey: [user.id, "review-entry", id],
    queryFn: () => inboxApi.getSubmission(id),
    enabled: !!id, gcTime: 0, retry: false,
  });

  useEffect(() => {
    const submission = lookup.data;
    if (!submission || lookup.isFetching || lookup.isError || !id) return;
    const { repositoryId } = submission;
    client.setQueryData([...queryKeys.inbox(user.id, repositoryId), "submission", id], submission);
    router.replace(`/repositories/${repositoryId}/inbox/${id}`);
  }, [client, id, lookup.data, lookup.isError, lookup.isFetching, router, user.id]);

  const back = <LinkButton href="/review" variant="secondary">{t("검토함으로")}</LinkButton>;
  const missing = !id || (lookup.error instanceof AppError && lookup.error.status === 404);

  return (
    <>
      <PageBar items={[{ label: t("홈"), href: "/home" }, { label: t("검토함") }]} />
      {missing ? (
        <ErrorState kind="missing" title={t("제출을 찾을 수 없어요")} description={t("이미 처리했거나 확인할 수 없는 제출이에요.")} action={back} />
      ) : lookup.isError ? (
        <QueryError error={lookup.error} title={t("제출을 불러오지 못했어요")} retry={() => lookup.refetch()} />
      ) : <Skeleton label={t("후보를 불러오는 중")} />}
    </>
  );
}
