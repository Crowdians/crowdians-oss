import "server-only";
import { createHash } from "node:crypto";
import axios, { type Method } from "axios";
import { serverConfig } from "./config";
import { parseUpstreamCookies, type SessionCookies } from "./session-cookies";

export type UpstreamResult = { status: number; data: unknown; setCookie?: string[]; retryAfter?: string; etag?: string };

// API 호출은 BFF만 한다. 요청마다 새 인스턴스를 만들어 사용자 간 상태를 공유하지 않는다.
// 요청·응답 본문, 쿠키, 토큰은 로그에 남기지 않는다.
export async function upstream(method: Method, path: string, options: { body?: unknown; cookies?: Record<string, string>; clientIp?: string; ifMatch?: string; headers?: Record<string, string> } = {}): Promise<UpstreamResult> {
  const { apiBase, internalSecret } = serverConfig();
  const cookie = Object.entries(options.cookies ?? {}).map(([name, value]) => `${name}=${value}`).join("; ");
  try {
    const image = method === "GET" && path.split("?")[0] === "/users/me/profile/image";
    const res = await axios.request({
      ...(image ? { responseType: "arraybuffer" as const } : {}),
      baseURL: apiBase,
      url: path,
      method,
      data: options.body,
      timeout: 15_000,
      maxRedirects: 0,
      validateStatus: () => true,
      headers: { Accept: image ? "image/png" : "application/json", "X-Internal-Auth": internalSecret, ...(cookie ? { Cookie: cookie } : {}), ...(options.clientIp ? { "X-Client-IP": options.clientIp } : {}), ...(options.ifMatch ? { "If-Match": options.ifMatch } : {}), ...(options.headers ?? {}) },
    });
    if (image && res.status !== 200) return { status: res.status, data: { error: { code: "image_unavailable" } } };
    const raw = (res.headers as Record<string, unknown>)["set-cookie"];
    const retryAfter = (res.headers as Record<string, unknown>)["retry-after"];
    return { status: res.status, data: res.data, setCookie: Array.isArray(raw) ? (raw as string[]) : undefined, retryAfter: typeof retryAfter === "string" ? retryAfter : undefined, etag: typeof (res.headers as Record<string, unknown>).etag === "string" ? ((res.headers as Record<string, unknown>).etag as string) : undefined };
  } catch {
    return { status: 502, data: { error: { code: "upstream_unavailable", message: "upstream unavailable" } } };
  }
}

// 서명·exp·iss·aud 및 세션 폐기 여부는 서명 키를 가진 API에서 검증한다.
export async function accessStatus(accessToken?: string) {
  if (!accessToken) return 401;
  return (await upstream("GET", "/users/me", {
    cookies: { accessToken }, headers: { "X-Web-Session-Check": "1" },
  })).status;
}

type Rotated = { ok: true; cookies: Required<SessionCookies> };
export type RefreshResult = Rotated | { ok: false; status: number; idle?: boolean };
type Recent = Rotated & { completed: number; expires: number; timer: NodeJS.Timeout };
type RefreshStore = {
  pending: Map<string, Promise<RefreshResult>>;
  recent: Map<string, Recent>;
};

// Next가 라우트별로 모듈을 따로 로드해도 같은 프로세스의 갱신 작업을 합친다.
const runtime = globalThis as typeof globalThis & { crowdiansRefresh?: RefreshStore };
const { pending, recent } = runtime.crowdiansRefresh ??= {
  pending: new Map<string, Promise<RefreshResult>>(),
  recent: new Map<string, Recent>(),
};
const MAX_ENTRIES = 1024;
const GRACE_MS = 10_000;

function forget(key: string) {
  const entry = recent.get(key);
  if (entry) clearTimeout(entry.timer);
  recent.delete(key);
}

function remember(key: string, result: Rotated) {
  const { access, refresh } = result.cookies;
  const ttl = Math.min(GRACE_MS, access.maxAge * 1000, refresh.maxAge * 1000);
  const oldest = recent.keys().next().value;
  if (recent.size >= MAX_ENTRIES && oldest !== undefined) forget(oldest);
  const completed = Date.now();
  const timer = setTimeout(() => forget(key), ttl);
  timer.unref();
  recent.set(key, { ...result, completed, expires: completed + ttl, timer });
}

async function rotate(key: string, refreshToken: string): Promise<RefreshResult> {
  const res = await upstream("POST", "/auth/refresh", { cookies: { refreshToken } });
  if (res.status !== 204) {
    const code = (res.data as { error?: { code?: string } } | null)?.error?.code;
    return { ok: false, status: res.status, idle: res.status === 401 && code === "idle_session" };
  }
  const { access, refresh } = parseUpstreamCookies(res.setCookie);
  if (!access || !refresh) return { ok: false, status: 502 };
  const result: Rotated = { ok: true, cookies: { access, refresh } };
  remember(key, result);
  return result;
}

export function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const key = createHash("sha256").update(refreshToken).digest("hex");
  const active = pending.get(key);
  if (active) return active;

  const entry = recent.get(key);
  const now = Date.now();
  if (entry && now < entry.expires) {
    // 늦게 도착한 응답이 쿠키 수명을 처음부터 다시 시작하지 않도록 한다.
    const elapsed = Math.max(0, Math.floor((now - entry.completed) / 1000));
    const { access, refresh } = entry.cookies;
    return Promise.resolve({ ok: true, cookies: {
      access: { ...access, maxAge: access.maxAge - elapsed },
      refresh: { ...refresh, maxAge: refresh.maxAge - elapsed },
    } });
  }
  if (entry) forget(key);
  // 진행 중인 요청을 퇴출하면 같은 토큰을 중복 교체할 수 있다.
  if (pending.size >= MAX_ENTRIES) return Promise.resolve({ ok: false, status: 503 });
  const attempt = rotate(key, refreshToken).finally(() => pending.delete(key));
  pending.set(key, attempt);
  return attempt;
}
