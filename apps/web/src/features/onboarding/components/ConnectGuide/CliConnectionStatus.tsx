"use client";

import { useMutationState, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useRepository } from "@/features/repository/hooks/use-repository";
import { isActiveAgent } from "@/features/connect/model/grant";
import { CliCommands } from "@/features/connect/components/CliCommands/CliCommands";
import { CliSetupPrompt } from "@/features/connect/components/CliSetupPrompt/CliSetupPrompt";
import { CliSteps } from "@/features/connect/components/CliSetupPrompt/CliSteps";
import { connectApi } from "@/features/connect/api";
import { CLI_NEXT_STEP, CLI_POLL_MS, CLI_WAIT_MS, findNewCli } from "@/features/connect/model/cli-onboarding";
import { useSession } from "@/features/session/SessionProvider";
import { SIGN_OUT_MUTATION_KEY } from "@/features/settings/use-sign-out";
import { useLocale } from "@/i18n/LocaleProvider";
import shared from "../OnboardingForm.module.scss";
import styles from "./CliConnectionStatus.module.scss";

function subscribe(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
}

export function CliConnectionStatus({ repositoryId }: { repositoryId: string }) {
  const { id } = useSession();
  const repository = useRepository(repositoryId);
  const { t } = useLocale();
  const router = useRouter();
  const visible = useSyncExternalStore(subscribe, () => !document.hidden, () => false);
  const signingOut = useMutationState({
    filters: { mutationKey: SIGN_OUT_MUTATION_KEY },
    select: (mutation) => mutation.state.status === "pending" || mutation.state.status === "success",
  }).some(Boolean);
  const baseline = useRef<Set<string> | undefined>(undefined);
  const [startedAt] = useState(() => Date.now());
  const [deadline, setDeadline] = useState<number | null>(startedAt + CLI_WAIT_MS);
  const [terminal, setTerminal] = useState(false);
  const success = useRef<HTMLDivElement>(null);
  const lastCheck = useRef<number | null>(null);
  const { data, refetch } = useQuery({
    queryKey: [id, "onboarding-cli", repositoryId, startedAt],
    queryFn: async ({ signal }) => {
      const { clients } = await connectApi.getConnections(signal);
      const accessible = clients.filter(client => client.kind === "cli" && client.renewable && isActiveAgent(client, repositoryId));
      const found = findNewCli(accessible, startedAt, baseline.current);
      baseline.current ??= new Set(clients.map(item => item.id));
      return { client: found, hasAccess: accessible.length > 0 };
    },
    enabled: query => !signingOut && visible && deadline !== null && !query.state.data?.client,
    refetchInterval: query => signingOut || query.state.data?.client ? false : CLI_POLL_MS,
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const client = data?.client;

  useEffect(() => {
    if (signingOut || !visible || client || deadline === null) return;
    const focus = () => {
      if (!document.hidden) void refetch({ cancelRefetch: false });
    };
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [signingOut, visible, client, deadline, refetch]);

  useEffect(() => {
    if (client || deadline === null) return;
    const timer = window.setTimeout(() => {
      lastCheck.current = deadline;
      setDeadline(null);
    }, Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline, client]);

  // Check once more in case the exchange completed while the page was hidden.
  useEffect(() => {
    if (!signingOut && visible && !client && deadline === null && lastCheck.current !== null) {
      lastCheck.current = null;
      void refetch({ cancelRefetch: false });
    }
  }, [signingOut, visible, client, deadline, refetch]);

  useEffect(() => {
    // Manual setup still needs the command that links this particular repository.
    if (signingOut || !client || !visible || terminal) return;
    const check = success.current?.getAnimations?.({ subtree: true })[0];
    if (!check) {
      router.replace(CLI_NEXT_STEP);
      return;
    }
    let cancelled = false;
    const advance = () => {
      if (!cancelled && !document.hidden) router.replace(CLI_NEXT_STEP);
    };
    void check.finished.then(advance, advance);
    return () => { cancelled = true; };
  }, [signingOut, client, visible, router, terminal]);

  const waitAgain = () => setDeadline(Date.now() + CLI_WAIT_MS);
  if (repository.isError) return <QueryError error={repository.error} retry={() => repository.refetch()} />;
  if (repository.isPending) return <Skeleton />;

  return <>
    <div className={shared.header}>
      <h1 className={shared.title}>{t("CLI로 프로젝트 연결하기")}</h1>
      <p className={`${shared.subtitle} ${styles.subtitle}`}>{client ? t("CLI 인증을 확인했어요.")
        : t("‘{0}’ 저장소에 연결해요.\n프롬프트를 복사해 프로젝트를 연 AI에 붙여넣으세요.", repository.data.name)}</p>
    </div>
    {!client && <CliSetupPrompt onboarding repositoryId={repositoryId} repositoryName={repository.data.name} onStart={source => {
      setTerminal(source === "terminal");
      waitAgain();
    }} />}
    {!client && data?.hasAccess && <div className={styles.existing}>
      <p>{t("이미 인증한 CLI라면 새 승인 창이 열리지 않아요. 프로젝트 연결 결과는 AI나 터미널에서 확인하세요.")}</p>
      <LinkButton href="/home" variant="secondary">{t("홈으로 이동")}</LinkButton>
    </div>}
    {!client && !data?.hasAccess && deadline === null && <p className={styles.paused}>
      <span role="status">{t("자동 확인을 멈췄어요.")}</span>{" "}
      <button type="button" onClick={waitAgain}>{t("다시 확인")}</button>
    </p>}
    {/* Keep the live region mounted while waiting for a connection. */}
    <div role="status">
      {client && <>
        <div ref={success} className={styles.success}>
          <Checkmark size={20} />
          <span>
            <strong>{t("CLI 인증 완료")}</strong>
            <small>{t(terminal ? "아래 명령을 프로젝트 폴더에서 실행해 연결을 마치세요." : "프로젝트 연결은 아직 확인하지 않았어요. 결과는 AI 대화에서 확인하세요.")}</small>
          </span>
        </div>
        {!terminal && <p className={styles.moving}>{t("홈으로 이동하고 있어요…")}</p>}
      </>}
    </div>
    {client && <CliSteps repository client={client} terminal={terminal} />}
    {client && terminal && <div className={styles.existing}>
      <CliCommands initOnly repositoryId={repositoryId} />
      <LinkButton href="/home" variant="secondary">{t("홈으로 이동")}</LinkButton>
    </div>}
  </>;
}
