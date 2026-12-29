import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig, type CreateAxiosDefaults } from "axios";
import { loginPath, sessionPath } from "@/lib/session-path";
import { AppError } from "./app-error";

// 요청/응답 본문, 토큰, 쿠키 값은 로그에 남기지 않는다.
function toAppError(error: unknown): AppError {
  if (error instanceof AxiosError) {
    // API·BFF 오류 형식: {"error":{"code","message"}}
    const body = error.response?.data as { error?: { code?: string; message?: string } } | undefined;
    const header = error.response?.headers?.["retry-after"];
    const seconds = typeof header === "string" && /^\d+$/.test(header) ? Number(header) : 0;
    return new AppError(
      error.response?.status ?? 0,
      body?.error?.code ?? "network_error",
      body?.error?.message ?? "요청을 처리하지 못했습니다",
      error.config?.url,
      Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined,
    );
  }
  return new AppError(0, "unknown", "알 수 없는 오류가 발생했습니다");
}

export function createHttpClient(config: CreateAxiosDefaults = {}, recoverSession = false): AxiosInstance {
  const client = axios.create({
    timeout: 15_000,
    headers: { Accept: "application/json" },
    ...config,
  });
  if (recoverSession) client.interceptors.response.use(undefined, recoverUnauthorized);
  client.interceptors.response.use(undefined, (error) => Promise.reject(error instanceof AppError ? error : toAppError(error)));
  return client;
}

// 브라우저 전용: 같은 출처 BFF(/api/*)만 호출한다. JWT는 HttpOnly 쿠키라 JS가 다루지 않는다.
export const browserClient = createHttpClient({ baseURL: "/api", withCredentials: true }, true);

function readCookie(name: string) {
  const match = document.cookie.split("; ").find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

// 쓰기 요청에는 CSRF 이중 제출 헤더를 붙인다(BFF가 쿠키와 대조).
browserClient.interceptors.request.use((config) => {
  const request = config as SessionRequest;
  request.generation = generation;
  const method = (config.method ?? "get").toUpperCase();
  if (typeof document !== "undefined") {
    if (request.retried && !request.sameLogin?.()) throw sessionChanged();
    const token = readCookie("csrfToken");
    // Login and explicit proof replace CSRF. Ordinary refresh preserves it.
    request.sameLogin = () => readCookie("csrfToken") === token;
    if (method !== "GET" && token) config.headers.set("X-CSRF-Token", token);
  }
  return config;
});

type SessionRequest = InternalAxiosRequestConfig & { generation?: number; retried?: boolean; sameLogin?: () => boolean };
let generation = 0;
let refreshing: { sameLogin: () => boolean; promise: Promise<void> } | undefined;
let leaving = false;

function sessionChanged() {
  return new AppError(403, "session_changed", "로그인 상태가 변경되었습니다");
}

function renewOnce(sameLogin: () => boolean) {
  if (!refreshing?.sameLogin()) {
    const promise = browserClient.post("/auth/refresh")
      .then(() => { if (sameLogin()) generation++; })
      .finally(() => { if (refreshing?.promise === promise) refreshing = undefined; });
    refreshing = { sameLogin, promise };
  }
  return refreshing.promise;
}

function leaveSession() {
  if (leaving) return;
  leaving = true;
  window.dispatchEvent(new Event("crowdians:session-expired"));
  window.location.replace(new URL(loginPath(window.location.pathname + window.location.search + window.location.hash), window.location.origin).href);
}

async function recoverUnauthorized(error: unknown) {
  if (!(error instanceof AxiosError) || error.response?.status !== 401 || !error.config || typeof window === "undefined") throw error;
  const config = error.config as SessionRequest;
  const sameLogin = config.sameLogin;
  if (!sameLogin) throw error;
  if (!sameLogin()) throw sessionChanged();
  const path = config.url ?? "";
  // 인증 폼의 401은 입력 오류다. 인증 경로의 보호된 요청은 BFF가 직접 갱신한다.
  if (path === "/users/me/analytics/activity") throw error;
  if (path.startsWith("/auth/")) {
    if (path === "/auth/logout-all" || path === "/auth/email/password/change" || path.startsWith("/auth/reauthenticate/")) leaveSession();
    throw error;
  }
  // A second resource denial is not an instruction to log out this browser.
  if (leaving || config.retried) throw error;
  if (!readCookie("csrfToken")) {
    // CSRF 쿠키까지 만료되면 POST 대신 페이지 갱신 경로에서 세션을 확인한다.
    leaving = true;
    const url = new URL("/api/auth/refresh", window.location.origin);
    url.searchParams.set("next", sessionPath(window.location.pathname + window.location.search));
    window.location.replace(url.href);
    throw error;
  }
  try {
    // 이미 끝난 이전 세대 요청의 늦은 401도 갱신을 다시 일으키지 않는다.
    if (config.generation === generation) await renewOnce(sameLogin);
  } catch (failure) {
    if (!sameLogin()) throw sessionChanged();
    if (failure instanceof AppError && failure.status === 401) leaveSession();
    throw failure;
  }
  if (!sameLogin()) throw sessionChanged();
  config.retried = true;
  return browserClient.request(config);
}
