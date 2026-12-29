"use client";

import { DocumentTabsProvider } from "@/features/documents/components/DocumentTabs/DocumentTabsProvider";
import type { ReactNode } from "react";
import { DocumentToolsProvider } from "@/features/documents/components/DocumentScreen/DocumentTools";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { SessionProvider, useSession } from "@/features/session/SessionProvider";
import { LoginNotice } from "@/features/session/components/LoginNotice";
import { RegistrationToastProvider } from "@/features/inbox/components/RegistrationToast";
import { CreateProvider } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { openSettings, SettingsDialog } from "@/features/settings/components/SettingsDialog/SettingsDialog";
import { WorkspaceNavigation } from "../MobileBar/MobileBar";
import { WorkspaceShell } from "../WorkspaceShell/WorkspaceShell";

function ShellWithUser({ children }: { children: ReactNode }) {
  const user = useSession();
  return <CreateProvider>
    <RegistrationToastProvider key={`registration:${user.id}`}>
      <DocumentTabsProvider userId={user.id}>
        <DocumentToolsProvider>
          <WorkspaceShell nav={<WorkspaceNavigation initial={[...user.displayName][0] ?? "?"} />}>{children}</WorkspaceShell>
        </DocumentToolsProvider>
      </DocumentTabsProvider>
    </RegistrationToastProvider>
    <LoginNotice key={`login:${user.id}`} onReview={() => openSettings("account")} />
    <SettingsDialog />
  </CreateProvider>;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider fallback={<Skeleton rows={7} />}>
      <ShellWithUser>{children}</ShellWithUser>
    </SessionProvider>
  );
}
