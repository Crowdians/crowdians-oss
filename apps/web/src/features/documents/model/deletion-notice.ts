import type { MessageKey } from "@/i18n/messages";

export const DELETED_DOCUMENTS_ID = "deleted-documents";

// Tells the user how long a deleted document can be restored and links to the place to do it.
export function deletionNotice(repositoryId: string, t: (key: MessageKey) => string) {
  return {
    message: t("문서를 삭제했어요. 무료는 7일, 개인 구독은 30일 안에 복구할 수 있어요."),
    link: { href: `/repositories/${repositoryId}/settings#${DELETED_DOCUMENTS_ID}`, label: t("복구하러 가기") },
  };
}
