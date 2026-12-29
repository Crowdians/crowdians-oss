"use client";

import { useState, useSyncExternalStore } from "react";
import { SessionProvider } from "@/features/session/SessionProvider";
import { CLI_AUTHORIZE, MCP_DEVICE, withApprovalReturn } from "@/lib/session-path";
import { CLI_ENTRY_STORAGE_KEY, readCliEntry, storedCliEntry, type CliEntry } from "../../model/cli-entry";
import { MCP_DEVICE_STORAGE_KEY, readMcpDeviceEntry, type McpDeviceEntry } from "../../model/consent";
import { CliResult, DeviceApproval } from "./DeviceApproval";

// Capture before session requests can redirect. Keep the snapshot local to this visit.
function createCapture(pendingProfile: boolean, mcpDevice: boolean) {
  const path = mcpDevice ? MCP_DEVICE : CLI_AUTHORIZE;
  const storageKey = mcpDevice ? MCP_DEVICE_STORAGE_KEY : CLI_ENTRY_STORAGE_KEY;
  let current: { entry: CliEntry | McpDeviceEntry; visit: number } | undefined;
  return {
    subscribe(notify: () => void) {
      function capture() {
        const fragment = window.location.hash;
        if (current && !fragment) return;
        if (fragment) window.history.replaceState(window.history.state, "", path);

        const previous = sessionStorage.getItem(storageKey);
        const entry = mcpDevice ? readMcpDeviceEntry(fragment, previous) : readCliEntry(fragment, previous);
        const stored = entry.kind === "mcp-device" ? entry.code : storedCliEntry(entry);
        if (stored) sessionStorage.setItem(storageKey, stored);
        else sessionStorage.removeItem(storageKey);
        if (pendingProfile && entry.kind !== "result") {
          window.location.replace(withApprovalReturn("/onboarding/profile", path));
        }
        current = { entry, visit: (current?.visit ?? 0) + 1 };
        notify();
      }
      capture();
      window.addEventListener("hashchange", capture);
      return () => window.removeEventListener("hashchange", capture);
    },
    snapshot: () => current,
  };
}

export function DeviceApprovalBootstrap({ pendingProfile, mcpDevice = false }: { pendingProfile: boolean; mcpDevice?: boolean }) {
  const [capture] = useState(() => createCapture(pendingProfile, mcpDevice));
  const current = useSyncExternalStore(capture.subscribe, capture.snapshot, () => undefined);

  if (current?.entry.kind === "result") return <CliResult result={current.entry.result} />;
  if (pendingProfile || !current) return <main aria-busy="true" />;
  return (
    <SessionProvider cli={!mcpDevice} fallback={<main aria-busy="true" />}>
      <DeviceApproval key={current.visit} entry={current.entry} />
    </SessionProvider>
  );
}
