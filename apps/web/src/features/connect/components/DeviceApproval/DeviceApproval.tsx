"use client";

import { setLastRepository } from "@/features/repository/model/last-repository";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import type { McpIdentity } from "@/lib/mcp-identity";
import { Button } from "@/components/ui/Button/Button";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import { Select } from "@/components/ui/Select/Select";
import { formatClock, useRemainingSeconds } from "@/features/auth/model/use-countdown";
import { useRepositories } from "@/features/repositories/hooks/use-repositories";
import { DEFAULT_SORT } from "@/features/repositories/model/sort";
import { useSession } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { logout } from "@/features/settings/api";
import { CLI_AUTHORIZE, MCP_AUTHORIZE, MCP_DEVICE, loginPath } from "@/lib/session-path";
import { connectApi } from "../../api";
import { CLI_ACCOUNT_SWITCHED, CLI_ENTRY_STORAGE_KEY, storedCliEntry, type CliEntry } from "../../model/cli-entry";
import { cliOutcome } from "../../model/cli-outcome";
import {
  canApprove,
  coversRepository,
  type Access,
  initialScopes,
  MCP_DEVICE_STORAGE_KEY,
  type McpDeviceEntry,
  normalizeCode,
  permissions,
  type ClientRequest,
  type Decision,
  type Scope,
} from "../../model/consent";
import { CliNotice } from "./CliNotice";
import { OwnerSwitch } from "./OwnerSwitch";
import { RepositoryAccess } from "./RepositoryAccess";
import { StatusIcon } from "./StatusIcon";
import { TargetRepository } from "./TargetRepository";
import styles from "./DeviceApproval.module.scss";

const errorMessages: Record<string, string> = {
  invalid_user_code: "코드를 확인하고 다시 입력하세요.",
  expired_token: "코드가 만료됐어요. AI에게 새 승인 주소를 요청하세요.",
  invalid_repository_scope: "저장소 접근 범위를 확인하세요.",
  invalid_scope: "요청된 권한을 확인하고 다시 연결하세요.",
  not_found: "요청 또는 저장소를 찾을 수 없어요.",
  already_decided: "이미 처리된 요청이에요.",
  rate_limited: "요청이 너무 많아요. 잠시 후 다시 시도하세요.",
};
function errorMessage(error: unknown) {
  return (
    (error instanceof AppError ? errorMessages[error.code] : undefined) ??
    "요청을 처리하지 못했어요. 다시 시도하세요."
  );
}

type Result = {
  decision: Decision["decision"] | "expired" | "already_decided" | "failed";
  callback?: string;
  repository?: string;
  scopes?: Scope[];
};

function Graphic({ mcp }: { mcp?: McpIdentity }) {
  const { t } = useLocale();
  return (
    <div className={styles.graphic} role="img" aria-label={t(mcp ? "Crowdians와 앱 연결" : "Crowdians와 터미널 연결")}>
      <span className={styles.logoCircle}>
        <Image src="/assets/auth/logo-mark.svg" alt="" width={24} height={24} />
      </span>
      <span className={styles.connector} aria-hidden="true" />
      <span className={styles.terminalCircle} aria-hidden="true">
        {mcp ? <AgentIcon agent={mcp.key ?? "mcp"} decorative /> : <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="m7 9 3 3-3 3m5 0h5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>}
      </span>
    </div>
  );
}

function ApprovalPage({ children }: { children: ReactNode }) {
  return (
    <main className={styles.page}>
      <Link href="/home" className={styles.brand}>
        <Image src="/assets/auth/logo-mark.svg" alt="" width={48} height={48} />
        Crowdians
      </Link>
      {children}
    </main>
  );
}

/** CLI가 인증을 마치고 돌려보낸 결과를 보여 준다. 로그인 여부와 관계없이 표시만 한다. */
export function CliResult({ result }: { result: "success" | "denied" | "failed" }) {
  return <ApprovalPage><CliNotice outcome={result} /></ApprovalPage>;
}

function PermissionIcon({ scope }: { scope: Scope }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {scope === "repositories:create" ? <path d="M12 4v16M4 12h16" /> : scope === "documents:read" ? (
        <>
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </>
      ) : (
        <path d="m22 2-7 20-4-9-9-4Z M11 13 22 2" />
      )}
    </svg>
  );
}

function PermissionFields({ orderedScopes, scopes, setScopes, disabled, account, grouped }: {
  orderedScopes: Scope[];
  scopes: Scope[];
  setScopes: (value: Scope[]) => void;
  disabled: boolean;
  account: boolean;
  /** 저장소 만들기도 같은 상자에 넣는다. */
  grouped: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <section className={styles.permissions} data-grouped={grouped}>
        <strong>{t("승인하면 할 수 있는 일")}</strong>
        <ul className={styles.capabilities}>
          {scopes.filter(scope => scope !== "repositories:create").map(scope => (
            <li key={scope} className={styles.scope}>
              <PermissionIcon scope={scope} />
              <span>
                <strong>{t(permissions[scope].title)}</strong>
                <small>{t(permissions[scope].help)}</small>
              </span>
            </li>
          ))}
        </ul>
        {orderedScopes.includes("repositories:create") && (
          <>
          {!grouped && <strong className={styles.optional}>{t("선택하면 할 수 있는 일")}</strong>}
          <label className={styles.scope}>
            <input
              type="checkbox"
              disabled={disabled || !account}
              checked={scopes.includes("repositories:create")}
              onChange={event => setScopes(event.target.checked
                ? [...scopes, "repositories:create"]
                : scopes.filter(scope => scope !== "repositories:create"))}
            />
            <span>
              <strong>{t(grouped ? "저장소 만들기 (선택)" : "저장소 만들기")}</strong>
              <small>{t(account ? permissions["repositories:create"].help
                : "모든 저장소를 허용할 때만 선택할 수 있어요.")}</small>
            </span>
          </label>
          </>
        )}
      </section>
      <p className={styles.cannot}>{t("계정 설정 변경과 문서 삭제는 허용되지 않아요.")}</p>
    </>
  );
}

function Consent({
  request,
  code,
  mcpDevice,
  loopback,
  finish,
  switchAccount,
  switching,
}: {
  request: ClientRequest;
  /** 기기 인증은 앱에서 보여 준 코드와 대조한다. */
  code?: string;
  mcpDevice: boolean;
  loopback: boolean;
  finish: (result: Result) => void;
  switchAccount: () => void;
  switching: boolean;
}) {
  const { t, locale } = useLocale();
  const user = useSession();
  const mcp = request.client.kind === "mcp";
  const identity = request.client.identity;
  const app = identity && (identity.key || mcpDevice) ? identity.name : t("MCP 앱");
  const repos = useRepositories("", DEFAULT_SORT);
  const [repositoryId, select] = useState(request.repositoryId ?? "");
  const legacy = request.repositoryScope === "repository";
  const orderedScopes = (Object.keys(permissions) as Scope[]).filter(scope =>
    request.scopes.includes(scope) && !(legacy && scope === "repositories:create")
  );
  const [scopes, setScopes] = useState<Scope[]>(() => initialScopes({ ...request, scopes: orderedScopes }));
  const secondsLeft = useRemainingSeconds(Date.parse(request.expiresAt));
  const { minutes, seconds } = formatClock(secondsLeft);
  const options = (repos.data ?? []).map(({ id, name }) => ({ value: id, label: name }));
  const selected = options.find((repo) => repo.value === repositoryId);
  const unverified = mcp && !identity?.key;
  const targetId = legacy ? null : request.targetRepositoryId;
  const [limited, setLimited] = useState(unverified || !!targetId);
  const target = options.find(repo => repo.value === targetId);
  const [ids, setIds] = useState<string[]>(targetId ? [targetId] : []);
  const selectedIds = options.filter(o => ids.includes(o.value)).map(o => o.value);
  const [showAccess, setShowAccess] = useState(unverified || !!targetId);
  const access: Access = legacy ? { repository_scope: "repository", repository_id: selected?.value ?? "" }
    : limited ? { repository_scope: "selected", repository_ids: selectedIds } : { repository_scope: "account" };
  const summary = legacy ? selected?.label
    : limited ? t(mcp ? "저장소 {0}개 선택됨" : "저장소 {0}개", selectedIds.length) : t("모든 저장소");
  const covered = !targetId || (!!target && coversRepository(access, targetId));
  const invalidAccess = !covered || (limited && !selectedIds.length);
  const expanded = showAccess || invalidAccess;
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const decision = useMutation({
    gcTime: 0,
    mutationFn: async (choice: Decision) => {
      if (mcpDevice) return connectApi.decideMcpDevice(request.requestId, choice);
      if (mcp) return connectApi.decideMcp(request, choice);
      if (loopback) return connectApi.decideLoopback(request.requestId, choice);
      await connectApi.decideDevice(request.requestId, choice);
    },
    onError: error => {
      if (unverified && !(error instanceof AppError && ["expired_token", "already_decided"].includes(error.code))) {
        finish({ decision: "failed" });
      }
    },
    onSuccess: (callback, choice) => {
      // CLI가 받을 인증 코드는 곧 만료되므로 결과 화면을 거치지 않고 바로 돌려보낸다.
      if (loopback && callback) {
        window.location.replace(callback);
        return;
      }
      finish({
        callback: callback || undefined,
        decision: choice.decision,
        repository: summary,
        scopes: choice.decision === "approve" ? choice.scopes : undefined,
      });
    },
    retry: false,
  });
  const terminal = decision.error instanceof AppError ? decision.error.code : undefined;
  useEffect(() => {
    if (decision.isPending || decision.isSuccess) return;
    if (terminal === "already_decided") finish({ decision: "already_decided" });
    else if (!secondsLeft || terminal === "expired_token") finish({ decision: "expired" });
  }, [secondsLeft, terminal, decision.isPending, decision.isSuccess, mcp, finish]);
  // CLI로 이동하는 동안에도 다시 누를 수 없게 한다.
  const deciding = decision.isPending || (loopback && decision.isSuccess) ? decision.variables.decision : undefined;
  const busy = switching || deciding !== undefined;
  const initial = (user.displayName.trim().charAt(0) || "C").toLocaleUpperCase(locale);
  return (
    <>
      <Graphic mcp={identity} />
      <header>
        <h1>
          <span className={styles.full}>{mcp ? t("{0} 연결 요청", app) : t("터미널에서 계정 접근을 요청했어요")}</span>
          <span className={styles.short}>{mcp ? t("{0} 연결 요청", app) : t("터미널에서 계정 접근을 요청했어요")}</span>
        </h1>
      </header>
      <div className={styles.account}>
        <span className={styles.avatar} aria-hidden="true">
          {initial}
        </span>
        <span className={styles.accountName}>
          <strong>{user.displayName}</strong>
          {user.email && <small>{user.email}</small>}
        </span>
        <button
          type="button"
          className={styles.switchAccount}
          disabled={busy}
          aria-expanded={mcp ? undefined : confirmingSwitch}
          onClick={mcp ? switchAccount : () => setConfirmingSwitch(open => !open)}
        >
          {mcp && <span className={styles.full}>{t("다른 계정으로 전환")}</span>}
          <span className={mcp ? styles.short : undefined}>{t("계정 전환")}</span>
        </button>
      </div>
      {confirmingSwitch && (
        <div className={styles.switchNotice} role="status">
          <p>{t("계정을 전환하면 이 요청을 이어서 승인할 수 없어요. 전환한 뒤 AI에게 새로 연결해 달라고 요청하세요.")}</p>
          <Button size="sm" variant="secondary" loading={switching} disabled={busy} onClick={switchAccount}>{t("로그아웃하고 전환")}</Button>
        </div>
      )}
      {targetId && repos.isSuccess && (
        <TargetRepository name={target?.label ?? t("저장소를 찾을 수 없어요.")} included={covered} />
      )}
      {code ? <>
        <div className={styles.codePanel}>
          <small><b>{t(mcpDevice ? "피클 확인 코드" : "터미널 확인 코드")}</b><span>{t("{0} 남음", minutes.padStart(2, "0") + ":" + seconds)}</span></small>
          <strong>{code}</strong>
        </div>
        {mcpDevice ? (
          <div className={styles.warning} role="alert">
            <b>{t("미확인 앱 · {0}", app)}</b>
            {t("피클에서 직접 연결을 시작했고 대화에 표시된 코드와 일치할 때만 승인하세요. 다른 사람이 보낸 요청은 거절하세요.")}
          </div>
        ) : <p className={styles.match}>{t("AI 대화나 터미널에 표시된 코드와 다르면 거절하세요.\n승인하면 자동으로 이어져요. 코드를 다시 입력하지 않아도 돼요.")}</p>}
      </> : identity ? !identity.key && (
        <div className={styles.warning} role="alert">
          <b>{t("미확인 앱 · {0}", identity.name)}</b>
          {t("Crowdians가 확인하지 않은 앱이에요. 직접 시작한 연결이 아니라면 거절하세요.")}
          <dl>
            <dt>{t("앱 정보 출처")}</dt><dd><bdi>{identity.name}</bdi></dd>
            <dt>{t("승인·거절 후 이동")}</dt>
            <dd><bdi>{request.client.callbackHost === "127.0.0.1" ? t("이 컴퓨터의 앱") : request.client.callbackHost}</bdi></dd>
          </dl>
        </div>
      ) : <p className={styles.match}>{t("직접 시작한 요청인지 확인하세요. 모르는 요청은 거절하세요.")}</p>}
      <div className={legacy ? styles.field : undefined}>
        {legacy && <strong>{t("연결할 저장소")}</strong>}
        {repos.isPending ? (
          <p role="status">{t("불러오는 중…")}</p>
        ) : repos.isError ? (
          <><span role="alert">{t("저장소를 불러오지 못했어요.")}</span>
            <RetryAction onClick={() => repos.refetch()} busy={repos.isFetching} /></>
        ) : !legacy && (!unverified || options.length > 0) ? (
          <>
          <div className={styles.accessHeader} data-expanded={expanded}>
            <strong>{expanded ? t("접근 범위") : t("접근 범위: {0}", summary ?? "")}</strong>
            <button type="button" disabled={busy || invalidAccess} aria-expanded={expanded}
              onClick={() => setShowAccess(!expanded)}>{t(expanded ? "접기" : "변경")}</button>
          </div>
          {expanded && <RepositoryAccess hideLegend options={options} limited={limited} ids={selectedIds} onChange={setIds}
            disabled={busy} required={target}
            onLimit={next => {
              setLimited(next);
              if (next) setScopes(values => values.filter(value => value !== "repositories:create"));
            }} />}
          </>
        ) : request.repositoryId ? (
          <div className={styles.fixed}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
              <rect x="5" y="10" width="14" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <span>
              {selected?.label ?? t("요청 또는 저장소를 찾을 수 없어요.")}
              {selected && <small>{t("이 프로젝트에 연결된 저장소")}</small>}
            </span>
          </div>
        ) : !options.length ? (
          <>
            {unverified && <p>{t("저장소를 먼저 만들어야 승인할 수 있어요.")}</p>}
            <Link href="/repositories/new" target="_blank" rel="noopener">
              {t("첫 저장소 만들기")} ↗
            </Link>
            <Button variant="secondary" onClick={() => repos.refetch()}>
              {t("다시 확인")}
            </Button>
          </>
        ) : (
          <Select
            aria-label={t("연결할 저장소")}
            value={repositoryId}
            disabled={busy}
            options={options}
            placeholder={t("저장소 선택")}
            onChange={select}
          />
        )}
      </div>
      <PermissionFields disabled={busy} orderedScopes={orderedScopes} grouped={legacy && !mcp}
        scopes={scopes} setScopes={setScopes} account={access.repository_scope === "account"} />
      {decision.error && <p role="alert">{t(errorMessage(decision.error))}</p>}
      <div className={styles.dock}>
        <div className={styles.target}>
          {(!mcp || unverified) && <strong>{summary ?? t("선택한 저장소 없음")} · {t("권한 {0}개", scopes.length)}</strong>}
          {mcp || !legacy ? <>
            <span>{t("연결은 최대 30일간 유지돼요.")}</span>
            <span>{t(mcp ? "설정 → 연결에서 기록 방식과 접근 범위를 언제든 바꿀 수 있어요." : "설정 → 연결에서 접근 범위를 언제든 바꿀 수 있어요.")}</span>
          </> : <span>{t("연결은 최대 30일간 유지돼요. 설정 → 연결에서 언제든 해제할 수 있어요.")}</span>}
        </div>
        <div className={styles.actions}>
          <Button
            size="lg"
            variant="secondary"
            disabled={busy}
            onClick={() => decision.mutate({ decision: "deny" })}
          >
            {deciding === "deny" ? t("거절 중…") : t("거절")}
          </Button>
          <Button
            size="lg"
            disabled={busy || (mcpDevice && !code) || (unverified && !options.length) || !canApprove(access, scopes) || !covered || !repos.isSuccess}
            loading={deciding === "approve"}
            onClick={() => decision.mutate({ decision: "approve", ...access, scopes })}
          >
            {deciding === "approve" ? t("승인 중…") : t("승인하기")}
          </Button>
        </div>
      </div>
      {mcp && !unverified && (
        <small className={styles.footerNote}>
          {t("승인 또는 거절 후 이동할 주소 · {0}", request.client.callbackHost ?? "")}
        </small>
      )}
    </>
  );
}

// 승인과 거절 모두 서버에서 검증된 동일한 콜백만 사용한다.
function ReturnToApp({ uri, app }: { uri: string; app: string }) {
  const { t } = useLocale();
  const started = useRef(false);
  const leave = useCallback(() => {
    if (started.current) return;
    started.current = true;
    try {
      window.location.replace(uri);
    } catch {
      started.current = false;
    }
  }, [uri]);
  useEffect(() => {
    const timer = window.setTimeout(leave, 1000);
    return () => window.clearTimeout(timer);
  }, [leave]);
  return <Button size="lg" onClick={leave}>{t("{0}로 돌아가기", app)}</Button>;
}

function formatCodeInput(value: string) {
  const chars = value
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, "")
    .slice(0, 8);
  return chars.length > 4 ? `${chars.slice(0, 4)}-${chars.slice(4)}` : chars;
}

// 다시 조회해도 결과가 같은 오류. 이때는 보관한 요청을 지운다.
const finalLookupErrors = ["invalid_user_code", "expired_token", "already_decided", "not_found", "invalid_scope"];

type Props = { mcpRequestId: string; entry?: undefined }
  | { entry: Exclude<CliEntry, { kind: "result" }> | McpDeviceEntry; mcpRequestId?: undefined };

export function DeviceApproval({ entry, mcpRequestId }: Props) {
  const mcpDevice = entry?.kind === "mcp-device";
  const mcp = mcpDevice || mcpRequestId !== undefined;
  const loopback = entry?.kind === "request";
  const requestId = loopback ? entry.requestId : mcpRequestId;
  const initialCode = mcpDevice || entry?.kind === "code" || entry?.kind === "manual" ? entry.code ?? "" : "";
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [input, setInput] = useState(initialCode);
  const [result, setResult] = useState<Result>();
  const autoLookupStarted = useRef(false);
  const [editingCode, setEditingCode] = useState((mcpDevice || entry?.kind === "manual") && !initialCode);
  const code = normalizeCode(input);
  const comparisonCode = mcpDevice ? code ?? undefined : entry?.kind === "code" && !editingCode ? entry.code : undefined;
  const lookup = useMutation({
    mutationFn: () => mcpDevice ? connectApi.lookupMcpDevice(input)
      : requestId === undefined ? connectApi.lookupDevice(input)
      : loopback ? connectApi.lookupLoopback(requestId) : connectApi.lookupMcp(requestId),
    retry: false,
    gcTime: 0,
  });
  const user = useSession();
  const userId = user.id;
  const lookupError = lookup.error instanceof AppError ? lookup.error.code : undefined;
  const outcome = entry && !mcpDevice && result?.decision !== "failed" ? cliOutcome({ entry, lookupError, decision: result?.decision }) : undefined;
  const unavailable = outcome === "targetUnavailable";
  const switchAccount = useMutation({
    mutationFn: () => logout(),
    onSuccess: () => {
      // 조회에 성공한 요청은 그 계정에 묶이므로 다른 계정으로 다시 조회하지 않는다.
      // 저장소를 소유하지 않은 계정의 조회는 묶이지 않아, 전환한 뒤 같은 요청을 이어서 쓴다.
      if (mcpDevice) {
        sessionStorage.removeItem(MCP_DEVICE_STORAGE_KEY);
      } else if (!mcp) {
        const source = loopback ? entry : code && { kind: comparisonCode ? "code" : "manual", code } as const;
        const pending = unavailable && source ? storedCliEntry(source) : null;
        if (lookup.data) sessionStorage.setItem(CLI_ENTRY_STORAGE_KEY, CLI_ACCOUNT_SWITCHED);
        else if (pending) sessionStorage.setItem(CLI_ENTRY_STORAGE_KEY, pending);
        else sessionStorage.removeItem(CLI_ENTRY_STORAGE_KEY);
      }
      setLastRepository(userId, null);
      queryClient.clear();
      window.location.replace(loginPath(mcpDevice ? MCP_DEVICE : mcp ? MCP_AUTHORIZE + "?request_id=" + mcpRequestId : CLI_AUTHORIZE));
    },
  });
  const switching = switchAccount.isPending || switchAccount.isSuccess;
  useEffect(() => {
    if (autoLookupStarted.current || (requestId === undefined ? !initialCode || !code : !requestId)) return;
    autoLookupStarted.current = true;
    lookup.mutate();
  }, [initialCode, code, lookup, requestId]);
  const request = lookup.data;
  const decided = result?.decision === "already_decided" || lookupError === "already_decided";
  const expired = result?.decision === "expired" || lookupError === "expired_token";
  const approved = result?.decision === "approve";
  const app = mcpDevice ? "Pickle" : request?.client.identity?.key ? request.client.identity.name : t("요청한 앱");
  const failed = result?.decision === "failed";
  const terminal = decided || expired || failed;
  // 로그인 만료나 일시적인 오류, 계정 전환이 필요할 때는 요청을 남겨 두어 로그인한 뒤 이어서 확인한다.
  const settled = (outcome !== undefined && !unavailable) || (mcpDevice && !!result)
    || (entry && !!lookupError && finalLookupErrors.includes(lookupError));
  useEffect(() => {
    if (settled && !switchAccount.isSuccess) sessionStorage.removeItem(mcpDevice ? MCP_DEVICE_STORAGE_KEY : CLI_ENTRY_STORAGE_KEY);
  }, [settled, switchAccount.isSuccess, mcpDevice]);
  if (outcome) return (
    <ApprovalPage>
      <CliNotice outcome={outcome}>
        {unavailable && <OwnerSwitch account={user.email || user.displayName}
          busy={switching}
          error={switchAccount.isError ? t(errorMessage(switchAccount.error)) : undefined}
          onSwitch={() => switchAccount.mutate()} />}
      </CliNotice>
    </ApprovalPage>
  );
  return (
    <ApprovalPage>
      <section className={styles.card} data-flow={mcp ? "mcp" : "cli"} data-result={terminal ? "terminal" : result?.decision}
        data-consent={Boolean(request && !terminal && !result)}>
        {switchAccount.isError && <p role="alert">{t(errorMessage(switchAccount.error))}</p>}
        {failed ? (
          <>
            <StatusIcon status="denied" />
            <header className={styles.resultHeading} role="alert">
              <h1>{t("연결 결과를 확인할 수 없어요")}</h1>
              <p>{t("앱에서 연결을 처음부터 다시 시작해 주세요.")}</p>
            </header>
          </>
        ) : terminal ? (
          <>
            <StatusIcon status={expired ? "expired" : "denied"} />
            <header className={styles.resultHeading} role="alert">
              <h1>{decided ? t("이미 처리된 요청이에요.") : t("MCP 연결 세션이 만료됐어요")}</h1>
              {expired && <p>{t("연결을 요청한 지 10분이 지났어요.")}</p>}
              <p>{t(decided ? "{0}에서 연결 상태를 확인해 주세요." : "이 창을 닫고 {0}에서 연결을 다시 시작해 주세요.", app)}</p>
            </header>
          </>
        ) : requestId !== undefined && (lookup.error || !requestId) ? (
          <>
            <StatusIcon status="denied" />
            <header className={styles.resultHeading} role="alert">
              <h1>{t(!requestId || lookupError === "not_found" ? "요청 또는 저장소를 찾을 수 없어요." : "연결 요청을 불러오지 못했어요")}</h1>
              <p>{!requestId || lookupError === "not_found" || lookupError === "invalid_scope"
                ? t("{0}에서 연결을 다시 시작해 주세요.", app) : t("잠시 후 다시 시도하세요.")}</p>
            </header>
            {lookup.isError && lookupError !== "not_found" && lookupError !== "invalid_scope" &&
              <RetryAction busy={lookup.isPending} onClick={() => lookup.mutate()} />}
          </>
        ) : result ? (
          <>
            <StatusIcon status={approved ? "success" : "denied"} />
            <header className={styles.resultHeading} role="status">
              <h1>{t(approved ? "{0} 접근을 승인했어요" : "{0} 연결을 거절했어요", app)}</h1>
              <p>{t(approved ? "{0}로 돌아가 연결을 마무리하세요." : "{0}에 권한을 부여하지 않았어요.", app)}</p>
            </header>
            {approved && (
              <div className={styles.summary}>
                <small>{t("연결 계정")}</small>
                <strong>{user.email || user.displayName}</strong>
                <small>{t("접근 범위")}</small>
                <strong>{result.repository}</strong>
                <span className={styles.chips}>
                  {result.scopes?.map(scope => <span key={scope}>{t(permissions[scope].title)}</span>)}
                </span>
              </div>
            )}
            {result.callback && <ReturnToApp uri={result.callback} app={app} />}
          </>
        ) : request ? (
          <Consent
            request={request}
            code={comparisonCode}
            mcpDevice={mcpDevice}
            loopback={loopback}
            finish={setResult}
            switching={switching}
            switchAccount={() => switchAccount.mutate()}
          />
        ) : !editingCode && !lookup.error ? (
          <p role="status">{t("불러오는 중…")}</p>
        ) : (
          <>
            <Graphic mcp={mcpDevice ? { name: "Pickle", key: null } : undefined} />
            <header>
              <h1>{t(mcpDevice ? "피클 확인 코드 입력" : "CLI 로그인 코드 입력")}</h1>
              <p className={styles.help} id="cli-code-help">{t(mcpDevice ? "피클 대화에 표시된 8자리 코드를 입력하세요." : "AI 대화나 터미널에 표시된 8자리 코드를 입력하세요.")}</p>
            </header>
            <div className={styles.account}>
              <small className={styles.accountName}>{t("현재 계정 · {0}", user.email || user.displayName)}</small>
              <button type="button" className={styles.switchAccount} disabled={switching || lookup.isPending}
                onClick={() => switchAccount.mutate()}>{t("로그아웃하고 전환")}</button>
            </div>
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                if (code && !lookup.isPending && !switching) lookup.mutate();
              }}
            >
              <label className={styles.field}>
                {t("확인 코드")}
                <input
                  type="text"
                  value={input}
                  maxLength={16}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  inputMode="text"
                  placeholder="XXXX-XXXX"
                  aria-describedby={lookup.error ? "cli-code-help cli-code-error" : "cli-code-help"}
                  aria-invalid={lookupError === "invalid_user_code"}
                  disabled={lookup.isPending || switching}
                  onChange={(event) => {
                    setEditingCode(true);
                    setInput(formatCodeInput(event.target.value));
                    lookup.reset();
                  }}
                />
              </label>
              {lookup.error ? <p id="cli-code-error" role="alert">{t(errorMessage(lookup.error))}</p> : null}
              <Button size="lg" type="submit" loading={lookup.isPending} disabled={!code || switching}>
                {t("계속")}
              </Button>
              <small>
                {t("다른 사람이 보낸 코드는 입력하지 마세요.")} {t("코드는 발급 후 10분 동안 유효해요.")}
              </small>
            </form>
          </>
        )}
      </section>
    </ApprovalPage>
  );
}
