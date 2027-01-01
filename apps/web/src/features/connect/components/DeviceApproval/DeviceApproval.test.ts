import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCliEntry, type CliEntry } from "../../model/cli-entry";
import type { ClientRequest } from "../../model/consent";
import { AppError } from "@/lib/http/app-error";
import { CliResult, DeviceApproval } from "./DeviceApproval";
import { RepositoryAccess } from "./RepositoryAccess";
import { RecordingChoice } from "./RecordingChoice";

type Mutation = { mutationFn: (value?: unknown) => Promise<unknown>; onSuccess?: (data: unknown, value: unknown) => void };
const { mutations, lookup, api, locale, repositories } = vi.hoisted(() => ({
  repositories: { empty: false },
  mutations: [] as Mutation[],
  lookup: { data: undefined as unknown, error: null as unknown },
  api: { lookupLoopback: vi.fn(), lookupDevice: vi.fn(), decideLoopback: vi.fn(), decideDevice: vi.fn(),
    lookupMcpDevice: vi.fn(), decideMcpDevice: vi.fn() },
  locale: { current: "ko" as "ko" | "en" },
}));
// DeviceApproval은 조회, 계정 전환, 결정 순서로 mutation을 만든다.
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: vi.fn() }),
  useMutation: (options: Mutation) => {
    mutations.push(options);
    return { mutate: vi.fn(), reset: vi.fn(), isPending: false, isSuccess: false, isError: false, error: null, ...(mutations.length === 1 ? lookup : {}) };
  },
}));
vi.mock("../../api", () => ({ connectApi: api }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user", displayName: "서윤", email: "seoyun@example.com" }) }));
vi.mock("@/features/repositories/hooks/use-repositories", () => ({
  useRepositories: () => ({ isSuccess: true, data: repositories.empty ? [] : [{ id: "target", name: "루틴 앱 아이디어" }, { id: "other", name: "Other" }] }),
}));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: locale.current, t: translator(locale.current) }) };
});

const requestId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
const request: ClientRequest = {
  requestId, client: { kind: "cli", name: "Crowdians CLI" }, repositoryScope: "account", repositoryId: null, targetRepositoryId: null,
  scopes: ["documents:read", "candidates:submit", "repositories:create"], expiresAt: "2099-01-01T00:00:00Z",
};
const byRequest = { kind: "request", requestId } as const;
const byCode = { kind: "code", code: "ABCD-2345" } as const;
const enteredCode = { kind: "manual", code: "ABCD-2345" } as const;
const render = (entry: Exclude<CliEntry, { kind: "result" }>) => renderToStaticMarkup(createElement(DeviceApproval, { entry }));
const approveButton = (html: string) => html.match(/<button[^>]*>승인하기<\/button>/)![0];

beforeEach(() => {
  mutations.length = 0;
  repositories.empty = false;
  lookup.data = request;
  lookup.error = null;
  locale.current = "ko";
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("브라우저 승인", () => {
  it("CLI 승인 전에 접힌 범위와 선택 권한, 기간과 편집 경로를 표시한다", () => {
    const html = render(byRequest);
    expect(html).toMatch(/접근 범위: 모든 저장소.*변경.*선택하면 할 수 있는 일.*저장소 만들기/s);
    expect(html).toMatch(/최대 30일간 유지돼요\..*설정 → 연결에서 접근 범위를 언제든 바꿀 수 있어요\..*승인하기/s);
    expect(html).not.toContain('type="radio"');
  });

  it("영문 MCP 승인 전에 기간과 편집 경로를 표시하고 복귀 주소도 유지한다", () => {
    locale.current = "en";
    lookup.data = { ...request, client: { kind: "mcp", name: "Muse", identity: { key: "muse", name: "Muse" }, callbackHost: "muse.ai" } };
    const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
    expect(html).toMatch(/Access lasts up to 30 days\..*Settings → Connections\..*Approve/s);
    expect(html).toContain("muse.svg");
    expect(html).toContain("After approval or denial, you’ll return to muse.ai.");
  });

  it("MCP 승인은 접근 범위를 접고 기록 방식 선택을 설정으로 옮긴다", () => {
    expect(render(byRequest)).not.toContain("기록 방식");
    mutations.length = 0;
    lookup.data = { ...request, scopes: ["candidates:submit"],
      client: { kind: "mcp", name: "Muse", identity: { key: "muse", name: "Muse" } } };
    const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
    expect(html).toContain("접근 범위: 모든 저장소");
    expect(html).toContain("변경");
    expect(html).not.toMatch(/간편 기록|type="radio"/);
    expect(html).not.toContain('aria-label="기본 저장소"');
  });

  it("간편 기록을 고르면 대상 저장소와 추가 확인 생략을 안내한다", () => {
    const options = [{ value: "target", label: "루틴 앱 아이디어" }];
    const html = renderToStaticMarkup(createElement(RecordingChoice, {
      options, target: "target", onChange: vi.fn(), disabled: false,
    }));
    expect(html).toMatch(/추가 확인 없이.*기본 저장소.*루틴 앱 아이디어/s);
  });

  it("피클 코드와 경고를 표시하고 저장소를 선택하기 전에는 승인을 막는다", async () => {
    lookup.data = { ...request, scopes: ["documents:read"],
      client: { kind: "mcp", name: "Pickle", identity: { key: null, name: "Pickle" } } };
    const entry = { kind: "mcp-device", code: "ABCD-2345" } as const;
    const html = renderToStaticMarkup(createElement(DeviceApproval, { entry }));
    expect(html).toMatch(/피클 확인 코드.*ABCD-2345.*미확인 앱 · Pickle/s);
    expect(html).toContain("피클에서 직접 연결을 시작했고");
    expect(html).not.toMatch(/터미널 확인 코드|승인·거절 후 이동|후보 제출|간편 기록/);
    expect(approveButton(html)).toContain("disabled");
    await mutations[0]!.mutationFn();
    await mutations[2]!.mutationFn({ decision: "deny" });
    expect(api.lookupMcpDevice).toHaveBeenCalledWith(entry.code);
    expect(api.decideMcpDevice).toHaveBeenCalledWith(requestId, { decision: "deny" });
    expect(api.lookupDevice).not.toHaveBeenCalled();
    expect(api.decideDevice).not.toHaveBeenCalled();
  });

  it("코드 없는 피클 주소에서는 수동 입력만 제공한다", () => {
    lookup.data = undefined;
    const html = renderToStaticMarkup(createElement(DeviceApproval, { entry: { kind: "mcp-device" } }));
    expect(html).toContain("피클 확인 코드 입력");
    expect(html).not.toMatch(/CLI 로그인|승인하기/);
  });

  it("CLI가 연 요청에는 코드와 남은 시간을 보여 주지 않는다", () => {
    const html = render(byRequest);
    expect(html).toContain("직접 시작한 요청인지 확인하세요. 모르는 요청은 거절하세요.");
    expect(html).toContain("모든 저장소 · 권한 2개");
    expect(html).not.toMatch(/터미널 확인 코드|남음|연결할 저장소/);
    expect(approveButton(html)).not.toContain("disabled");
  });

  it("구버전 링크로 받은 코드는 터미널과 대조하도록 남은 시간과 함께 표시한다", () => {
    const html = render(byCode);
    expect(html).toMatch(/터미널 확인 코드.*남음.*ABCD-2345/);
    expect(html).toContain("코드를 다시 입력하지 않아도 돼요.");
  });

  it("코드를 입력하기 전에 계정을 확인하고 전환할 수 있다", () => {
    lookup.data = undefined;
    const html = render({ kind: "manual" });
    expect(html).toMatch(/현재 계정 · seoyun@example.com.*로그아웃하고 전환.*<input/s);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>계속<\/button>/);
    expect(html).not.toContain("승인하기");
    const removeItem = vi.fn();
    const setItem = vi.fn();
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    vi.stubGlobal("sessionStorage", { removeItem, setItem });
    vi.stubGlobal("localStorage", { removeItem: vi.fn() });
    mutations[1]?.onSuccess?.(undefined, undefined);
    expect(removeItem).toHaveBeenCalledWith("crowdians:cli-entry");
    expect(setItem).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/login?next=%2Fcli%2Fauthorize");
  });

  it("직접 입력한 코드는 다시 대조하지 않고 권한 승인만 받는다", async () => {
    const html = render(enteredCode);
    expect(html).not.toMatch(/터미널 확인 코드|ABCD-2345|코드를 다시|<form/);
    expect(approveButton(html)).not.toContain("disabled");
    await mutations[0]?.mutationFn();
    expect(api.lookupDevice).toHaveBeenCalledWith(enteredCode.code);
    expect(api.decideDevice).not.toHaveBeenCalled();
  });

  it("연결할 저장소와 포함 여부를 보여 주고, 찾을 수 없으면 승인을 막는다", () => {
    lookup.data = { ...request, targetRepositoryId: "target" };
    const html = render(byRequest);
    expect(html).toMatch(/연결할 저장소.*루틴 앱 아이디어.*>포함됨</);
    expect(html).toMatch(/checked=""[^>]*\/>선택한 저장소만/);
    expect(html).toContain('aria-selected="true"');
    expect(approveButton(html)).not.toContain("disabled");
    mutations.length = 0;
    lookup.data = { ...request, targetRepositoryId: "missing" };
    expect(approveButton(render(byRequest))).toContain("disabled");
  });

  it("조회와 결정은 요청 방식에 맞는 API만 쓴다", async () => {
    render(byRequest);
    await mutations[0]!.mutationFn();
    await mutations[2]!.mutationFn({ decision: "deny" });
    expect(api.lookupLoopback).toHaveBeenCalledWith(requestId);
    expect(api.decideLoopback).toHaveBeenCalledWith(requestId, { decision: "deny" });
    mutations.length = 0;
    render(byCode);
    await mutations[0]!.mutationFn();
    await mutations[2]!.mutationFn({ decision: "deny" });
    expect(api.lookupDevice).toHaveBeenCalledWith("ABCD-2345");
    expect(api.decideDevice).toHaveBeenCalledWith(requestId, { decision: "deny" });
  });

  it("승인과 거절 모두 결과를 기다리지 않고 CLI로 돌려보낸다", () => {
    const replace = vi.fn();
    render(byRequest);
    vi.stubGlobal("window", { location: { replace } });
    mutations[2]!.onSuccess!("http://127.0.0.1:51234/callback?state=a&error=access_denied", { decision: "deny" });
    expect(replace).toHaveBeenCalledExactlyOnceWith("http://127.0.0.1:51234/callback?state=a&error=access_denied");
  });

  it("계정을 전환하면 이전 요청 대신 새 요청이 필요하다는 표시만 남긴다", () => {
    const replace = vi.fn();
    const setItem = vi.fn();
    render(byRequest);
    vi.stubGlobal("window", { location: { replace } });
    vi.stubGlobal("sessionStorage", { setItem, removeItem: vi.fn() });
    vi.stubGlobal("localStorage", { setItem: vi.fn(), removeItem: vi.fn() });
    mutations[1]!.onSuccess!(undefined, undefined);
    expect(setItem).toHaveBeenCalledWith("crowdians:cli-entry", "switched");
    expect(replace).toHaveBeenCalledWith("/login?next=%2Fcli%2Fauthorize");
  });
});

describe("저장소를 소유하지 않은 계정", () => {
  const switchFrom = (entry: Exclude<CliEntry, { kind: "result" }>) => {
    lookup.data = undefined;
    lookup.error = new AppError(404, "target_repository_unavailable", "");
    const html = render(entry);
    const replace = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    vi.stubGlobal("sessionStorage", { setItem, removeItem: vi.fn() });
    vi.stubGlobal("localStorage", { setItem: vi.fn(), removeItem: vi.fn() });
    mutations[1]!.onSuccess!(undefined, undefined);
    expect(replace).toHaveBeenCalledWith("/login?next=%2Fcli%2Fauthorize");
    return { html, stored: setItem.mock.calls.find(([key]) => key === "crowdians:cli-entry")![1] as string };
  };

  it.each([byRequest, byCode, enteredCode])("소유 계정으로 전환하면 같은 요청을 이어서 쓴다 (%j)", entry => {
    const { html, stored } = switchFrom(entry);
    expect(html).toMatch(/이 계정에서는 저장소를 연결할 수 없어요.*현재 계정 · seoyun@example\.com.*로그아웃하고 전환/s);
    expect(html).not.toMatch(/찾을 수 없어요|승인하기/);
    expect(readCliEntry("", stored)).toEqual(entry);
  });
});

describe("승인할 수 없는 요청", () => {
  it.each([
    [byRequest, "crowdians login"],
    [byCode, "새 코드 입력"],
    [enteredCode, "새 코드 입력"],
  ] as const)("%j의 만료는 CLI 연결 세션과 재시작 방법을 안내한다", (entry, help) => {
    lookup.data = undefined;
    lookup.error = new AppError(400, "expired_token", "");
    const html = render(entry);
    expect(html).toMatch(/role="alert".*CLI 연결 세션이 만료됐어요.*10분/s);
    expect(html).toContain(help);
    expect(html).not.toContain(entry.kind === "request" ? "새 코드 입력" : "crowdians login");
    expect(html).not.toMatch(/<form|승인하기|ABCD-2345/);
  });

  it.each([
    [{ mcpRequestId: requestId }, "요청한 앱"],
    [{ entry: { kind: "mcp-device", code: "ABCD-2345" } }, "Pickle"],
  ] as const)("%j의 만료는 MCP 연결을 시작한 앱으로 안내한다", (props, app) => {
    lookup.data = undefined;
    lookup.error = new AppError(400, "expired_token", "");
    const html = renderToStaticMarkup(createElement(DeviceApproval, props));
    expect(html).toMatch(/role="alert".*MCP 연결 세션이 만료됐어요.*10분/s);
    expect(html).toContain("이 창을 닫고 " + app + "에서 연결을 다시 시작해 주세요.");
    expect(html).not.toMatch(/<form|승인하기|ABCD-2345|새 코드 입력|crowdians login/);
  });

  it.each([
    [{ entry: byRequest }, "CLI sign-in command"],
    [{ entry: enteredCode }, "Enter a new code"],
    [{ mcpRequestId: requestId }, "Close this tab and restart the connection"],
  ] as const)("만료 후 안내와 동작을 영어로도 표시한다 (%j)", (props, help) => {
    locale.current = "en";
    lookup.data = undefined;
    lookup.error = new AppError(400, "expired_token", "");
    const html = renderToStaticMarkup(createElement(DeviceApproval, props));
    expect(html).toContain(help);
    expect(html).not.toMatch(/[가-힣]/);
  });

  it.each([
    [byRequest, "already_decided", "이미 처리된 요청이에요"],
    [byRequest, "not_found", "연결 요청을 찾을 수 없어요"],
  ] as const)("%j %s는 터미널과 AI 대화에 맞춰 안내한다", (entry, code, title) => {
    lookup.data = undefined;
    lookup.error = new AppError(400, code, code);
    const html = render(entry);
    expect(html).toContain(title);
    expect(html).toMatch(/터미널.*AI/);
    expect(html).not.toMatch(/<form|crowdians login|다시 시도/);
  });

  it("일시적인 오류는 같은 요청으로 다시 시도할 수 있다", () => {
    lookup.data = undefined;
    lookup.error = new AppError(503, "unavailable", "unavailable");
    expect(render(byRequest)).toMatch(/연결 요청을 불러오지 못했어요.*다시 시도/);
  });

  it("계정을 전환했거나 요청 번호가 잘못됐으면 조회하지 않고 안내한다", () => {
    lookup.data = undefined;
    expect(render({ kind: "switched" })).toContain("새 연결 요청이 필요해요");
    expect(render({ kind: "request", requestId: "" })).toContain("연결 요청을 찾을 수 없어요");
  });
});

it("루프백 결과에 따라 인증 성공과 거절, 실패를 구분한다", () => {
  const success = renderToStaticMarkup(createElement(CliResult, { result: "success" }));
  expect(success).toContain("CLI 인증 완료");
  expect(success).toContain("직접 로그인했다면 연결 안내의 crowdians link 명령을 실행하세요.");
  expect(renderToStaticMarkup(createElement(CliResult, { result: "denied" }))).toContain("연결 요청을 거절했어요");
  const failed = renderToStaticMarkup(createElement(CliResult, { result: "failed" }));
  expect(failed).toMatch(/role="alert".*CLI 인증을 마치지 못했어요.*터미널이나 AI 대화에서 확인하세요\./);
  expect(failed).not.toContain("인증 완료");
  locale.current = "en";
  expect(renderToStaticMarkup(createElement(CliResult, { result: "success" }))).not.toMatch(/[가-힣]/);
});

it("대상 저장소가 빠지면 자동으로 넣지 않고 추가 버튼을 보여 준다", () => {
  const onChange = vi.fn();
  const access = (ids: string[], required?: { value: string; label: string }) => renderToStaticMarkup(createElement(RepositoryAccess, {
    options: [{ value: "target", label: "루틴 앱 아이디어" }, { value: "other", label: "Other" }],
    ids, required, limited: true, onChange, onLimit: vi.fn(), disabled: false,
  }));
  const target = { value: "target", label: "루틴 앱 아이디어" };
  expect(access(["other"], target)).toMatch(/aria-invalid="true".*‘루틴 앱 아이디어’ 저장소를 포함해야 승인할 수 있어요\..*저장소 추가/);
  expect(access(["target"], target)).toContain('aria-invalid="false"');
  expect(access([])).toMatch(/aria-invalid="false".*승인하려면 저장소를 한 개 이상 골라 주세요\./);
  expect(access([])).not.toContain("저장소 추가");
  expect(onChange).not.toHaveBeenCalled();
});

it.each(["chatgpt.com", "Codex"])("승인 화면에서 미확인 앱 %s에는 MCP 기본 아이콘을 표시한다", name => {
  lookup.data = { ...request, client: { kind: "mcp", name, identity: { key: null, name } } };
  const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
  expect(html).not.toMatch(/openai.svg|codex-color.svg/);
  expect(html).toContain("M10 3l2.3 6.7");
});

it("미확인 앱은 저장소 선택 전 승인을 막고 생성 권한만 선택할 수 있다", () => {
  lookup.data = { ...request, client: { kind: "mcp", name: "bot.example", identity: { key: null, name: "bot.example" }, callbackHost: "127.0.0.1" } };
  const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
  expect(html).toContain("이 컴퓨터의 앱");
  expect(html).toContain("저장소 0개 선택됨 · 권한 2개");
  expect(html).toContain("선택하면 할 수 있는 일");
  expect(html).toContain("모든 저장소를 허용할 때만 선택할 수 있어요.");
  expect(html.match(/type="checkbox"/g)).toHaveLength(1);
  expect(approveButton(html)).toContain("disabled");
});

it("미확인 앱에 연결할 저장소가 없으면 승인 불가 사유와 생성 경로를 안내한다", () => {
  repositories.empty = true;
  lookup.data = { ...request, client: { kind: "mcp", name: "bot.example", identity: { key: null, name: "bot.example" } } };
  const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
  expect(html).toContain("저장소를 먼저 만들어야 승인할 수 있어요.");
  expect(html).toContain('href="/repositories/new"');
  expect(html).toContain("다시 확인");
  expect(approveButton(html)).toContain("disabled");
});

it("renders the English empty repository guidance for an unverified MCP app", () => {
  locale.current = "en";
  repositories.empty = true;
  lookup.data = { ...request, client: { kind: "mcp", name: "bot.example", identity: { key: null, name: "bot.example" } } };
  const html = renderToStaticMarkup(createElement(DeviceApproval, { mcpRequestId: requestId }));
  expect(html).toContain("Create a repository before approving this connection.");
  expect(html).toMatch(/<a[^>]*href="\/repositories\/new"[^>]*>Create your first repository/);
  expect(html).toMatch(/<button[^>]*>Check again<\/button>/);
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Approve<\/button>/);
});
