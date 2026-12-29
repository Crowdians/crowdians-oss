import type { ConnectedApp } from "./types";

export const CLI_WAIT_MS = 10 * 60_000;
export const CLI_POLL_MS = 3000;
export const CLI_NEXT_STEP = "/home";

type CliGrant = Pick<ConnectedApp, "id" | "kind" | "createdAt" | "renewable" | "repositoryScope">;

// /connections only returns active grants. A grant can arrive before the first snapshot.
export function findNewCli<T extends CliGrant>(clients: T[], startedAt: number, baseline?: Set<string>) {
  return clients.find(client => client.kind === "cli" && client.renewable
    && (client.repositoryScope === "account" || client.repositoryScope === "selected")
    && (baseline ? !baseline.has(client.id) : Date.parse(client.createdAt) >= startedAt));
}
