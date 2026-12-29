import { clearDocumentWorkspace } from "@/features/documents/model/document-workspace";
import { setLastRepository } from "@/features/repository/model/last-repository";
import { fetchCliSession } from "@/features/session/api";
import { useOptionalSession } from "@/features/session/SessionProvider";
import { AppError } from "@/lib/http/app-error";
import { withApprovalReturn } from "@/lib/session-path";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { logout, withdraw } from "./api";

function hasCsrfToken() {
  return document.cookie.split(";").some((entry) => /^csrfToken=.+/.test(entry.trim()));
}

async function logoutWithoutCsrf() {
  try {
    await fetchCliSession();
  } catch (error) {
    // Only treat the browser as signed out after the server confirms the session is gone.
    if (error instanceof AppError && error.status === 401) return;
    throw error;
  }
  await logout(false);
}

type SignOutAction = "logout" | "all" | "withdraw";

async function signOutSession(action: SignOutAction) {
  if (action === "withdraw") return withdraw();
  if (action === "all") return logout(true);
  if (!hasCsrfToken()) return logoutWithoutCsrf();
  try {
    await logout(false);
  } catch (error) {
    // Re-check session state when the CSRF cookie disappeared during the request.
    if (error instanceof AppError && error.status === 403 && error.code === "csrf_token" && !hasCsrfToken()) {
      return logoutWithoutCsrf();
    }
    throw error;
  }
}

export const SIGN_OUT_MUTATION_KEY = ["auth", "sign-out"] as const;

type SignOutOptions = {
  redirectTo?: "/login" | "/";
  preserveApprovalReturn?: boolean;
  beforeLogout?: () => Promise<void>;
};

const WORKSPACE_OWNER_KEY = "crowdians.workspaceOwner";

function storedWorkspaceOwner() {
  try {
    return sessionStorage.getItem(WORKSPACE_OWNER_KEY);
  } catch {
    return null;
  }
}

function clearStoredWorkspaceOwner() {
  try {
    sessionStorage.removeItem(WORKSPACE_OWNER_KEY);
  } catch {
    /* Storage is blocked. */
  }
}

export function useSignOut({ redirectTo = "/login", preserveApprovalReturn = false, beforeLogout }: SignOutOptions = {}) {
  const session = useOptionalSession();
  const client = useQueryClient();
  return useMutation({
    mutationKey: SIGN_OUT_MUTATION_KEY,
    mutationFn: async (action: SignOutAction) => {
      if (action === "logout" && beforeLogout) await beforeLogout();
      await signOutSession(action);
    },
    onSuccess: () => {
      const userId = session?.id ?? storedWorkspaceOwner();
      if (userId) {
        clearDocumentWorkspace(userId);
        setLastRepository(userId, null);
      }
      clearStoredWorkspaceOwner();
      void client.cancelQueries();
      const next = preserveApprovalReturn ? new URLSearchParams(window.location.search).get("next") : null;
      const destination = redirectTo === "/" ? "/" : withApprovalReturn("/login", next);
      window.location.replace(new URL(destination, window.location.origin).href);
    },
  });
}
