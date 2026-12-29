import type { CliEntry } from "./cli-entry";

export type CliOutcome =
  | "success" | "failed" | "approved" | "denied"
  | "codeExpired" | "requestExpired" | "decided" | "notFound" | "switched" | "targetUnavailable";

type State = {
  entry: Exclude<CliEntry, { kind: "result" }>;
  lookupError?: string;
  decision?: "approve" | "deny" | "expired" | "already_decided";
};

/**
 * 승인 화면 대신 보여 줄 안내를 고른다. 아직 결정할 수 있으면 undefined다.
 * 인증 완료(success)는 CLI가 저장까지 마치고 알려 준 결과에만 쓴다. 코드 방식은 여기서 승인 여부까지만 알 수 있다.
 */
export function cliOutcome({ entry, lookupError, decision }: State): CliOutcome | undefined {
  const loopback = entry.kind === "request";
  if (entry.kind === "switched") return "switched";
  if (lookupError === "target_repository_unavailable") return "targetUnavailable";
  if (decision === "already_decided" || lookupError === "already_decided") return "decided";
  if (decision === "expired" || lookupError === "expired_token") return loopback ? "requestExpired" : "codeExpired";
  if (decision) return decision === "approve" ? "approved" : "denied";
  if (loopback && (!entry.requestId || lookupError === "not_found")) return "notFound";
}
