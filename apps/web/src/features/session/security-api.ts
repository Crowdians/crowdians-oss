import { browserClient } from "@/lib/http/client";

type SessionDto = {
  id: string;
  browser: string | null;
  platform: string | null;
  current: boolean;
  created_at: string;
  last_active_at: string;
};

function session(row: SessionDto) {
  return {
    id: row.id, current: row.current, device: [row.browser, row.platform].filter(Boolean).join(" · "),
    createdAt: row.created_at, lastActiveAt: row.last_active_at,
  };
}

export type WebSession = ReturnType<typeof session>;

export const securityApi = {
  async sessions() {
    return (await browserClient.get<SessionDto[]>("/users/me/sessions")).data.map(session);
  },
  async revoke(id: string) {
    await browserClient.delete(`/users/me/sessions/${id}`);
  },
  async notice() {
    const { data } = await browserClient.get<SessionDto | null>("/users/me/session-notice");
    // The gateway represents an empty JSON response as {}.
    return data?.id ? session(data) : null;
  },
  async acknowledge(id: string) {
    await browserClient.post(`/users/me/session-notice/${id}/acknowledge`);
  },
  async password(password: string) {
    await browserClient.post("/auth/reauthenticate/password", { password });
  },
  async social(provider: "google" | "github" | "x") {
    const { pathname, search, hash } = window.location;
    const { data } = await browserClient.post<{ url: string }>(
      `/auth/reauthenticate/${provider === "x" ? "twitter" : provider}`,
      { next: pathname + search + hash },
    );
    window.location.assign(data.url);
  },
};
