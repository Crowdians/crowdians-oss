import { useState } from "react";
import type { ClientSettings } from "@/features/connect/api";
import { Button } from "@/components/ui/Button/Button";
import { RecordingChoice } from "@/features/connect/components/DeviceApproval/RecordingChoice";
import { RepositoryAccess } from "@/features/connect/components/DeviceApproval/RepositoryAccess";
import { useUpdateClient } from "@/features/connect/hooks/use-connect";
import type { ConnectedApp } from "@/features/connect/model/types";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./ConnectionEditor.module.scss";

type Props = {
  client: ConnectedApp;
  options: { value: string; label: string }[];
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
};

export function ConnectionEditor({ client, options, onClose, onBusyChange }: Props) {
  const { t } = useLocale();
  const update = useUpdateClient(onBusyChange);
  const [initial] = useState(client);
  const [limited, setLimited] = useState(client.repositoryScope !== "account");
  const [ids, setIds] = useState(client.repositoryId ? [client.repositoryId] : client.repositoryIds);
  const [target, setTarget] = useState(client.quickRecordRepositoryId ?? null);
  const selected = options.filter(option => ids.includes(option.value));
  const destinations = limited ? selected : options;
  const writable = client.kind === "mcp" && client.scopes.includes("candidates:submit");
  const quick = !writable || target === null ? null : destinations.find(o => o.value === target)?.value ?? "";
  const busy = update.isPending;
  const settings: ClientSettings = {};
  const mode = limited ? "selected" : "account";
  if (mode !== initial.repositoryScope) settings.repository_scope = mode;
  if (limited && (initial.repositoryScope !== "selected" || selected.length !== initial.repositoryIds.length ||
      selected.some(option => !initial.repositoryIds.includes(option.value)))) {
    settings.repository_ids = selected.map(option => option.value);
  }
  if (writable && quick !== (initial.quickRecordRepositoryId ?? null)) {
    settings.quick_record_repository_id = quick;
  }
  const changed = Object.keys(settings).length > 0;

  return <div className={styles.editor}>
    <RepositoryAccess editing options={options} limited={limited} onLimit={setLimited}
      ids={selected.map(o => o.value)} onChange={setIds} disabled={busy} />
    {limited && client.scopes.includes("repositories:create") &&
      <small>{t("저장하면 저장소 만들기 권한이 해제돼요. 다시 허용하려면 재승인이 필요해요.")}</small>}
    {writable && <RecordingChoice options={destinations} target={quick} onChange={setTarget} disabled={busy} />}
    {writable && (target === null) !== (initial.quickRecordRepositoryId == null) &&
      <small role="status">{t("기록 방식을 바꾸면 앱에서 연결을 새로고침해야 반영될 수 있어요.")}</small>}
    {update.isError && <p role="alert">{t("연결 설정을 저장하지 못했어요. 접근 범위를 확인하고 다시 시도해 주세요.")}</p>}
    <div className={styles.actions}>
      <Button variant="secondary" disabled={busy} onClick={onClose}>{t("취소")}</Button>
      <Button loading={busy} disabled={busy || !changed || (limited && !selected.length) || quick === ""}
        onClick={() => update.mutate({ grantId: client.id, settings }, { onSuccess: onClose })}>{t("저장")}</Button>
    </div>
  </div>;
}
