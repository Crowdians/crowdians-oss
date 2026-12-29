import { isSubmissionId as isUuid } from "@/lib/session-path";
import { normalizeCode } from "./consent";

export const CLI_ENTRY_STORAGE_KEY = "crowdians:cli-entry";
/** 계정을 전환하면 이전 요청은 쓸 수 없다. 로그인 후 새 요청이 필요하다고 안내하기 위한 표시다. */
export const CLI_ACCOUNT_SWITCHED = "switched";

export type CliEntry =
  /** CLI가 연 브라우저. 요청 번호가 올바르지 않으면 빈 문자열이다. */
  | { kind: "request"; requestId: string }
  /** 구버전 CLI가 보낸 링크. 승인할 때 터미널과 대조해야 한다. */
  | { kind: "code"; code: string }
  /** CLI가 인증을 끝내고 돌려보낸 결과. 표시에만 쓴다. */
  | { kind: "result"; result: "success" | "denied" | "failed" }
  | { kind: "switched" }
  /** 사용자가 입력한 코드는 소유 계정으로 전환할 때만 이어서 쓴다. */
  | { kind: "manual"; code?: string };

/** 주소의 fragment를 먼저 읽고, 없으면 로그인하는 동안 보관한 요청을 이어서 쓴다. */
export function readCliEntry(fragment: string, stored: string | null): CliEntry {
  if (fragment === "#device") return { kind: "manual" };
  if (!fragment && stored === CLI_ACCOUNT_SWITCHED) return { kind: "switched" };
  const params = new URLSearchParams(fragment.replace(/^#/, "") || stored || "");
  const result = params.get("result");
  if (result === "success" || result === "denied" || result === "failed") return { kind: "result", result };
  const requestId = params.get("request_id");
  if (requestId !== null) return { kind: "request", requestId: isUuid(requestId) ? requestId.toLowerCase() : "" };
  const code = normalizeCode(params.get("user_code") ?? "");
  if (code) return { kind: "code", code };
  // 외부 링크의 값으로 코드 대조를 건너뛸 수 없도록 이 탭에 보관한 값만 복원한다.
  const entered = !fragment && normalizeCode(params.get("entered_code") ?? "");
  return entered ? { kind: "manual", code: entered } : { kind: "manual" };
}

/** 로그인하는 동안 보관할 값. 보관할 요청이 없으면 null이다. */
export function storedCliEntry(entry: CliEntry) {
  if (entry.kind === "request" && entry.requestId) return "request_id=" + entry.requestId;
  if (entry.kind === "code") return "user_code=" + entry.code;
  if (entry.kind === "manual" && entry.code) return "entered_code=" + entry.code;
  return entry.kind === "switched" ? CLI_ACCOUNT_SWITCHED : null;
}
