import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import { useSignOut } from "./use-sign-out";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  logout: vi.fn(),
  withdraw: vi.fn(),
  fetchCliSession: vi.fn(),
  clear: vi.fn(),
  setLast: vi.fn(),
  cancelQueries: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("./api", () => ({ logout: mocks.logout, withdraw: mocks.withdraw }));
vi.mock("@/features/session/api", () => ({ fetchCliSession: mocks.fetchCliSession }));
vi.mock("@/features/session/SessionProvider", () => ({ useOptionalSession: mocks.session }));
vi.mock("@/features/documents/model/document-workspace", () => ({ clearDocumentWorkspace: mocks.clear }));
vi.mock("@/features/repository/model/last-repository", () => ({ setLastRepository: mocks.setLast }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ cancelQueries: mocks.cancelQueries }),
  useMutation: ({ mutationFn, onSuccess }: { mutationFn: (action: string) => Promise<void>; onSuccess: () => void }) => ({
    mutateAsync: (action: string) => mutationFn(action).then(onSuccess),
  }),
}));

const origin = "https://app.test";
const csrfError = new AppError(403, "csrf_token", "forbidden");
const unauthorizedError = new AppError(401, "unauthorized", "unauthorized");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockReturnValue({ id: "user" });
  vi.stubGlobal("document", { cookie: "other=1; csrfToken=present" });
  vi.stubGlobal("window", { location: { origin, search: "?next=%2Fcli%2Fauthorize", replace: mocks.replace } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it("기본 로그아웃은 승인 경로가 있어도 로그인 화면으로 이동한다", async () => {
  await useSignOut().mutateAsync("logout");
  expect(mocks.logout).toHaveBeenCalledWith(false);
  expect(mocks.fetchCliSession).not.toHaveBeenCalled();
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/login");
});

it.each([
  ["?next=%2Fcli%2Fauthorize", "/login?next=%2Fcli%2Fauthorize"],
  ["?next=https://other.test", "/login"],
])("CSRF 쿠키가 없고 세션도 401이면 정리 후 허용된 승인 경로만 유지한다 (%s)", async (search, path) => {
  document.cookie = "other=1";
  window.location.search = search;
  mocks.fetchCliSession.mockRejectedValueOnce(unauthorizedError);
  await useSignOut({ preserveApprovalReturn: true }).mutateAsync("logout");
  expect(mocks.fetchCliSession).toHaveBeenCalledOnce();
  expect(mocks.logout).not.toHaveBeenCalled();
  expect(mocks.clear).toHaveBeenCalledWith("user");
  expect(mocks.setLast).toHaveBeenCalledWith("user", null);
  expect(mocks.cancelQueries).toHaveBeenCalledOnce();
  expect(mocks.replace).toHaveBeenCalledWith(origin + path);
});

it("CSRF 쿠키만 없고 세션이 살아 있으면 재발급 후 실제 로그아웃을 호출한다", async () => {
  document.cookie = "other=1";
  mocks.fetchCliSession.mockResolvedValueOnce({ id: "user" });
  await useSignOut().mutateAsync("logout");
  expect(mocks.fetchCliSession).toHaveBeenCalledOnce();
  expect(mocks.logout).toHaveBeenCalledWith(false);
  expect(mocks.clear).toHaveBeenCalledWith("user");
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/login");
});

it("CSRF 쿠키가 없을 때 세션 확인이 401 외 오류로 실패하면 그대로 전달한다", async () => {
  document.cookie = "other=1";
  const serverError = new AppError(503, "unavailable", "unavailable");
  mocks.fetchCliSession.mockRejectedValueOnce(serverError);
  await expect(useSignOut().mutateAsync("logout")).rejects.toBe(serverError);
  expect(mocks.logout).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("요청 중 쿠키가 사라져 403 csrf_token이 나면 세션 401 확인 후 로그아웃 완료로 처리한다", async () => {
  mocks.logout.mockImplementationOnce(async () => { document.cookie = ""; throw csrfError; });
  mocks.fetchCliSession.mockRejectedValueOnce(unauthorizedError);
  await useSignOut().mutateAsync("logout");
  expect(mocks.fetchCliSession).toHaveBeenCalledOnce();
  expect(mocks.logout).toHaveBeenCalledTimes(1);
  expect(mocks.clear).toHaveBeenCalledWith("user");
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/login");
});

it("요청 중 쿠키가 사라져 403 csrf_token이 나도 세션이 살아 있으면 재시도해 로그아웃한다", async () => {
  mocks.logout
    .mockImplementationOnce(async () => { document.cookie = ""; throw csrfError; })
    .mockResolvedValueOnce(undefined);
  mocks.fetchCliSession.mockResolvedValueOnce({ id: "user" });
  await useSignOut().mutateAsync("logout");
  expect(mocks.fetchCliSession).toHaveBeenCalledOnce();
  expect(mocks.logout).toHaveBeenCalledTimes(2);
  expect(mocks.clear).toHaveBeenCalledWith("user");
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/login");
});

it.each([
  [csrfError, true],
  [new AppError(403, "csrf_origin", "forbidden"), false],
  [new AppError(500, "server_error", "failed"), false],
  [new Error("network"), false],
] as const)("실제 로그아웃 오류는 그대로 전달한다 (%s)", async (error, keepCookie) => {
  mocks.logout.mockImplementationOnce(async () => {
    if (!keepCookie) document.cookie = "";
    throw error;
  });
  await expect(useSignOut().mutateAsync("logout")).rejects.toBe(error);
  expect(mocks.fetchCliSession).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it.each(["all", "withdraw"] as const)("쿠키가 없어도 %s 요청을 실행하고 실패를 전달한다", async (action) => {
  document.cookie = "";
  const request = action === "all" ? mocks.logout : mocks.withdraw;
  request.mockRejectedValueOnce(csrfError);
  await expect(useSignOut().mutateAsync(action)).rejects.toBe(csrfError);
  expect(mocks.fetchCliSession).not.toHaveBeenCalled();
  if (action === "all") expect(mocks.logout).toHaveBeenCalledWith(true);
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("세션 제공자가 없는 온보딩에서는 가입 대기 취소 후 로그아웃하고 랜딩으로 이동한다", async () => {
  mocks.session.mockReturnValue(null);
  const removeItem = vi.fn();
  vi.stubGlobal("sessionStorage", { getItem: () => "owner", removeItem });
  const cancelPending = vi.fn().mockResolvedValue(undefined);
  await useSignOut({ redirectTo: "/", beforeLogout: cancelPending }).mutateAsync("logout");
  expect(cancelPending).toHaveBeenCalledBefore(mocks.logout);
  expect(mocks.logout).toHaveBeenCalledWith(false);
  expect(mocks.clear).toHaveBeenCalledWith("owner");
  expect(mocks.setLast).toHaveBeenCalledWith("owner", null);
  expect(removeItem).toHaveBeenCalledWith("crowdians.workspaceOwner");
  expect(mocks.cancelQueries).toHaveBeenCalledOnce();
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/");
});

it("가입 대기 취소에 실패하면 로그아웃과 화면 이동을 중단한다", async () => {
  const error = new Error("cancel failed");
  const beforeLogout = vi.fn().mockRejectedValue(error);
  await expect(useSignOut({ redirectTo: "/", beforeLogout }).mutateAsync("logout")).rejects.toBe(error);
  expect(mocks.logout).not.toHaveBeenCalled();
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("세션 제공자와 저장소 접근이 없어도 로그아웃 후 랜딩으로 이동한다", async () => {
  mocks.session.mockReturnValue(null);
  vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); } });
  await useSignOut({ redirectTo: "/" }).mutateAsync("logout");
  expect(mocks.clear).not.toHaveBeenCalled();
  expect(mocks.cancelQueries).toHaveBeenCalledOnce();
  expect(mocks.replace).toHaveBeenCalledWith(origin + "/");
});
