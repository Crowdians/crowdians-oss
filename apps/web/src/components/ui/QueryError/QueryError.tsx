"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import { LinkButton } from "../Button/LinkButton";
import { ErrorState } from "../ErrorState/ErrorState";

type Props = { error: unknown; retry: () => void; title?: string; resource?: "document" | "repository" | "candidate" };

export function QueryError({ error, retry, title, resource }: Props) {
  const { t } = useLocale();
  const status = error instanceof AppError ? error.status : undefined;
  if (status === 403) {
    return <ErrorState kind="forbidden" title={t(resource === "document" ? "이 문서를 볼 권한이 없어요" : resource === "candidate" ? "이 후보를 볼 권한이 없어요" : "접근 권한이 없어요")}
      description={t("접근할 수 있는 저장소를 확인해 주세요.")}
      action={<LinkButton href="/repositories" variant="secondary">{t("전체 저장소 목록")}</LinkButton>} />;
  }
  if (status === 404) {
    const missing = resource === "document" ? "문서를 찾을 수 없어요" : resource === "repository" ? "저장소를 찾을 수 없어요" : "요청한 정보를 찾을 수 없어요";
    const description = resource === "repository"
      ? t("저장소가 삭제되었거나 현재 계정으로 열 수 없어요. 저장소를 만든 계정으로 로그인했는지, 링크가 올바른지 확인해 주세요.")
      : t("주소가 잘못되었거나 삭제된 항목이에요.");
    return <ErrorState kind="missing" title={t(missing)} description={description}
      action={resource === "document" ? <LinkButton href="/documents" variant="secondary">{t("전체 문서 보기")}</LinkButton>
        : <LinkButton href="/repositories" variant="secondary">{t("전체 저장소 목록")}</LinkButton>} />;
  }
  return <ErrorState title={title ?? t("정보를 불러오지 못했어요")} description={t("잠시 후 다시 시도해 주세요")}
    action={<RetryAction onClick={retry} />} />;
}
