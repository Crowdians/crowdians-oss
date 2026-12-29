export const CLI_AUTHORIZE = "/cli/authorize";

export const MCP_AUTHORIZE = "/mcp/authorize";
export const MCP_DEVICE = "/mcp/device";
const requestIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function isSubmissionId(id: unknown): id is string {
  return typeof id === "string" && requestIdPattern.test(id);
}

export function approvalReturn(value?: string | string[] | null) {
  if (value === CLI_AUTHORIZE || value === MCP_DEVICE) return value;
  if (typeof value !== "string") return;
  const review = "/review?submission_id=";
  if (value.startsWith(review) && isSubmissionId(value.slice(review.length))) return value;
  if (!value.startsWith(MCP_AUTHORIZE + "?request_id=")) return;
  const id = value.slice(MCP_AUTHORIZE.length + "?request_id=".length);
  if (requestIdPattern.test(id)) return value;
}

// 가입 단계에는 승인 페이지와 제출 검토 주소만 전달한다. 기기 코드는 URL에 포함하지 않는다.
export function withApprovalReturn(path: string, next?: string | null) {
  if (!next || !approvalReturn(next)) return path;
  return path + (path.includes("?") ? "&" : "?") + "next=" + encodeURIComponent(next);
}

// 인증·API 주소로 되돌아가거나 외부 호스트로 이동하지 않도록 최종 경로를 검사한다.
export function sessionPath(value?: string | null): string {
  if (value && approvalReturn(value)) return value;
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/home";
  try {
    const url = new URL(value, "https://app.invalid");
    if (url.origin !== "https://app.invalid" || !/^\/(home|repositories|documents|search|review|onboarding)(\/|$)/.test(url.pathname)) return "/home";
    url.searchParams.delete("_rsc");
    return url.pathname + url.search + url.hash;
  } catch {
    return "/home";
  }
}

export function loginPath(next: string) {
  return "/login?next=" + encodeURIComponent(sessionPath(next));
}
