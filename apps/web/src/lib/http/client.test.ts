import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const replace = vi.fn();
const dispatch = vi.fn();
const endpoints: string[] = [];

function deny(config: InternalAxiosRequestConfig): never {
  throw new AxiosError("Unauthorized", undefined, config, undefined, {
    status: 401, statusText: "Unauthorized", headers: {}, config, data: {},
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("window", {
    location: { origin: "https://app.example.org", pathname: "/home", search: "", hash: "", replace },
    dispatchEvent: dispatch,
  });
  vi.stubGlobal("document", { cookie: "csrfToken=" + crypto.randomUUID() });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  endpoints.length = 0;
});

it.each(["/users/me", "/auth/logout-all", "/auth/email/password/change", "/auth/cli-session"])(
  "does not end a replacement login when a previous %s request is denied",
  async path => {
    const { browserClient } = await import("./client");
    browserClient.defaults.adapter = async config => {
      endpoints.push(config.url!);
      document.cookie = "csrfToken=" + crypto.randomUUID();
      return deny(config);
    };
    await expect(browserClient.post(path)).rejects.toMatchObject({ code: "session_changed" });
    expect(endpoints).toEqual([path]);
    expect(dispatch).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  },
);

it.each([204, 401])("isolates a pending refresh returning %s from the new login", async status => {
  const { browserClient } = await import("./client");
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let renewals = 0;
  browserClient.defaults.adapter = async config => {
    const path = config.url!;
    endpoints.push(path);
    if (path === "/auth/refresh") {
      if (++renewals === 1) {
        started.resolve();
        await release.promise;
        if (status === 401) return deny(config);
      }
    } else if (path !== "/users/me" || renewals < 2) {
      return deny(config);
    }
    return { config, headers: {}, data: {}, status: 204, statusText: "OK" };
  };
  const previous = browserClient.post("/documents");
  await started.promise;
  document.cookie = "csrfToken=" + crypto.randomUUID();
  try {
    expect((await browserClient.get("/users/me")).status).toBe(204);
  } finally { release.resolve(); }
  await expect(previous).rejects.toMatchObject({ code: "session_changed" });
  expect(endpoints).toEqual(["/documents", "/auth/refresh", "/users/me", "/auth/refresh", "/users/me"]);
  expect(dispatch).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();
});

it("does not classify a refused replay as an editing conflict", async () => {
  const { browserClient } = await import("./client");
  browserClient.defaults.adapter = async config => {
    document.cookie = "csrfToken=" + crypto.randomUUID();
    return deny(config);
  };
  await expect(browserClient.patch("/documents/example")).rejects.toMatchObject({ status: 403, code: "session_changed" });
});

it("does not convert a repeated resource 401 into an explicit logout", async () => {
  const { browserClient } = await import("./client");
  browserClient.defaults.adapter = async config => {
    endpoints.push(config.url!);
    if (config.url !== "/auth/refresh") return deny(config);
    return { config, headers: {}, data: {}, status: 204, statusText: "OK" };
  };
  await expect(browserClient.get("/users/me")).rejects.toMatchObject({ status: 401 });
  expect(endpoints).toEqual(["/users/me", "/auth/refresh", "/users/me"]);
  expect(replace).not.toHaveBeenCalled();
});

it("leaves the expired login only when its own refresh is denied", async () => {
  const { browserClient } = await import("./client");
  browserClient.defaults.adapter = async config => deny(config);
  await expect(browserClient.get("/users/me")).rejects.toMatchObject({ status: 401 });
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(replace).toHaveBeenCalledExactlyOnceWith("https://app.example.org/login?next=%2Fhome");
});
