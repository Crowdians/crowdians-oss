import { NextResponse, type NextRequest } from "next/server";
import { clientIp } from "@/server/client-ip";
import { callApi } from "@/server/api-gateway";
import { clearAccount, clearGithubCookies } from "@/server/clear-account";
import { GITHUB_TOKEN_COOKIE } from "@/server/oauth";

// BFF가 API로 전달하는 경로·메서드 허용 목록. 화면을 추가할 때 여기에 한 줄씩 늘린다.
const UUID = "[0-9a-fA-F-]{36}";
const ALLOWED: { methods: string[]; pattern: RegExp }[] = [
  { methods: ["POST"], pattern: /^(?:cli\/(?:device|loopback)|mcp(?:\/device)?)\/(lookup|decision)$/ },
  { methods: ["POST"], pattern: /^users\/me\/analytics\/activity$/ },
  { methods: ["GET", "PUT", "PATCH"], pattern: /^users\/me\/analytics$/ },
  { methods: ["GET", "PUT", "DELETE"], pattern: /^users\/me\/plan-notice$/ },
  { methods: ["GET", "DELETE"], pattern: /^users\/me$/ },
  { methods: ["GET"], pattern: /^users\/me\/(sessions|session-notice)$/ },
  { methods: ["DELETE"], pattern: new RegExp(`^users/me/sessions/${UUID}$`) },
  { methods: ["POST"], pattern: new RegExp(`^users/me/session-notice/${UUID}/acknowledge$`) },
  { methods: ["GET", "DELETE"], pattern: /^users\/me\/deleted-content$/ },
  { methods: ["GET", "PATCH"], pattern: /^users\/me\/profile$/ },
  { methods: ["GET", "POST", "DELETE"], pattern: /^users\/me\/profile\/image$/ },
  { methods: ["GET"], pattern: /^users\/me\/interests\/suggestions$/ },
  { methods: ["GET", "PUT"], pattern: /^users\/me\/interests$/ },
  { methods: ["GET", "POST"], pattern: /^repositories$/ },
  { methods: ["GET"], pattern: /^home$/ },
  { methods: ["GET"], pattern: /^connections$/ },
  { methods: ["PATCH", "DELETE"], pattern: new RegExp(`^connections/clients/${UUID}$`) },
  { methods: ["DELETE"], pattern: /^connections\/github$/ },
  { methods: ["GET"], pattern: /^connections\/github\/repositories$/ },
  { methods: ["GET", "PUT", "DELETE"], pattern: new RegExp(`^connections/github/repositories/${UUID}$`) },
  { methods: ["DELETE"], pattern: new RegExp(`^repositories/${UUID}/grants/${UUID}$`) },
  { methods: ["GET", "PATCH", "DELETE"], pattern: new RegExp(`^repositories/${UUID}$`) },
  { methods: ["GET"], pattern: new RegExp(`^repositories/${UUID}/(overview|timeline|documents|graph|deleted-documents)$`) },
  { methods: ["DELETE"], pattern: new RegExp(`^repositories/${UUID}/deleted-documents/${UUID}$`) },
  { methods: ["POST"], pattern: new RegExp(`^repositories/${UUID}/deleted-documents/${UUID}/restore$`) },
  { methods: ["PUT"], pattern: new RegExp(`^repositories/${UUID}/start-document$`) },
  { methods: ["POST"], pattern: /^registrations$/ },
  { methods: ["POST"], pattern: new RegExp(`^repositories/${UUID}/documents$`) },
  { methods: ["POST"], pattern: new RegExp(`^registrations/${UUID}/undo$`) },
  { methods: ["GET"], pattern: /^submissions$/ },
  { methods: ["GET"], pattern: new RegExp(`^submissions/${UUID}$`) },
  { methods: ["GET", "PATCH", "DELETE"], pattern: new RegExp(`^candidates/${UUID}$`) },
  { methods: ["POST"], pattern: new RegExp(`^candidates/${UUID}/(register|review-state)$`) },
  { methods: ["GET"], pattern: /^search$/ },
  { methods: ["GET"], pattern: /^documents$/ },
  { methods: ["GET"], pattern: new RegExp(`^documents/${UUID}/revisions(/${UUID})?$`) },
  { methods: ["GET", "PATCH", "DELETE"], pattern: new RegExp(`^documents/${UUID}$`) },
  { methods: ["GET"], pattern: new RegExp(`^documents/${UUID}/backlinks$`) },
];

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const joined = path.join("/");
  const method = request.method;
  if (method !== "GET" && method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") {
    return new NextResponse(null, { status: 405 });
  }
  if (!ALLOWED.some((rule) => rule.methods.includes(method) && rule.pattern.test(joined))) {
    return NextResponse.json({ error: { code: "not_found", message: "not found" } }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (joined.startsWith("cli/") || joined.startsWith("mcp/")) {
    const body = await request.json().catch(() => null);
    return callApi(request, "POST", "/" + joined, body, { headers: { "X-Client-IP": clientIp(request) } });
  }
  let body: unknown;
  if (method !== "GET") {
    const type = request.headers.get("content-type") ?? "";
    body = type.startsWith("multipart/form-data") ? await request.formData().catch(() => undefined) : await request.json().catch(() => undefined);
  }
  // GitHub 목록·동기화만 서버가 쿠키의 토큰을 API로 전달한다(X-GitHub-Token). 그 밖의 요청에는 붙이지 않는다.
  const githubToken = joined.startsWith("connections/github/repositories") && method !== "DELETE" ? request.cookies.get(GITHUB_TOKEN_COOKIE)?.value : undefined;
  const response = await callApi(request, method, `/${joined}${request.nextUrl.search}`, body, githubToken ? { headers: { "X-GitHub-Token": githubToken } } : {});
  if (joined === "users/me" && method === "DELETE" && response.status === 204) {
    clearAccount(response);
  }
  if (joined === "connections/github" && method === "DELETE" && response.status === 204) clearGithubCookies(response);
  return response;
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
