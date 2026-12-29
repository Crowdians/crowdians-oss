import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { formatMonthDay, formatRelativeTime } from "@/lib/format/relative-time";
import type { ConnectedApp } from "./types";

export function grantLabel(client: ConnectedApp, locale: Locale) {
  const t = translator(locale);
  const label = client.renewable ? t("자동 갱신") : t("수동 토큰");
  const expires = new Date(client.expiresAt);
  if (!Number.isFinite(expires.getTime())) return label;
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(expires);
  return label + " · " + t("{0} 만료", date);
}

export function cliGrantDetails(client: Pick<ConnectedApp, "createdAt" | "lastReadAt" | "expiresAt" | "renewable"> & { lastRecordAt?: string | null }, locale: Locale, now = Date.now()) {
  const t = translator(locale);
  const expiry = formatMonthDay(client.expiresAt, locale);
  const time = client.renewable ? "" : new Date(client.expiresAt).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const lastUsedAt = [client.lastRecordAt, client.lastReadAt]
    .filter((date): date is string => !!date)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return [
    t("{0} 인증", formatMonthDay(client.createdAt, locale)),
    lastUsedAt ? t("마지막 사용 {0}", formatRelativeTime(lastUsedAt, now, locale)) : t("아직 사용 안 함"),
    client.renewable ? t("자동 갱신 · {0} 만료", expiry) : t("{0} {1} 만료", expiry, time),
  ];
}

/** "모든 저장소 · 권한 2개"처럼 승인한 범위를 줄여 보여 준다. */
export function accessSummary({ repositoryScope, repositoryIds, scopes }: Pick<ConnectedApp, "repositoryScope" | "repositoryIds" | "scopes">, locale: Locale) {
  const t = translator(locale);
  const range = repositoryScope === "account" ? t("모든 저장소")
    : t("저장소 {0}개", repositoryScope === "selected" ? repositoryIds.length : 1);
  return range + " · " + t("권한 {0}개", scopes.length);
}

export function canAccessRepository(client: Pick<ConnectedApp, "repositoryScope" | "repositoryId" | "repositoryIds">, id: string) {
  switch (client.repositoryScope) {
    case "account": return true;
    case "selected": return client.repositoryIds.includes(id);
    case "repository": return client.repositoryId === id;
    default: return false;
  }
}

export function isActiveAgent(client: ConnectedApp, repositoryId?: string, now = Date.now()) {
  return (client.kind === "cli" || client.kind === "mcp") && Date.parse(client.expiresAt) > now
    && (repositoryId === undefined || canAccessRepository(client, repositoryId));
}
