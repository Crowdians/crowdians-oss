import "server-only";
import { createHash, randomBytes } from "node:crypto";

// 라우트 경로의 제공자 이름(콜백 URI에 쓰임)과 API에 보내는 provider 값은 다를 수 있다.
export type OAuthProviderId = "google" | "github" | "twitter";
export const API_PROVIDER: Record<OAuthProviderId, "google" | "github" | "x"> = { google: "google", github: "github", twitter: "x" };

export function isOAuthProvider(value: string): value is OAuthProviderId {
  return value === "google" || value === "github" || value === "twitter";
}

const SETTINGS = {
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid profile",
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    clientSecret: () => process.env.GOOGLE_CLIENT_SECRET,
  },
  github: {
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    scope: "read:user",
    clientId: () => process.env.GITHUB_CLIENT_ID,
    clientSecret: () => process.env.GITHUB_CLIENT_SECRET,
  },
  twitter: {
    authorizeUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    scope: "users.read tweet.read",
    clientId: () => process.env.TWITTER_CLIENT_ID,
    clientSecret: () => process.env.TWITTER_CLIENT_SECRET,
  },
} as const;

export const OAUTH_STATE_COOKIE = "oauthState";
export const OAUTH_VERIFIER_COOKIE = "oauthVerifier";

export const newState = () => randomBytes(32).toString("base64url");

export function newPkce() {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function isConfigured(provider: OAuthProviderId) {
  const s = SETTINGS[provider];
  return Boolean(s.clientId() && s.clientSecret());
}

export function authorizationUrl(provider: OAuthProviderId, params: { state: string; challenge: string; redirectUri: string; scope?: string }) {
  const s = SETTINGS[provider];
  const url = new URL(s.authorizeUrl);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: s.clientId() ?? "",
    redirect_uri: params.redirectUri,
    scope: params.scope ?? s.scope,
    state: params.state,
    code_challenge: params.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url;
}

export type OAuthIdentity = { subject: string; displayName: string };

const SUBJECT = /^\S{1,200}$/;
const clean = (name: unknown) => (typeof name === "string" ? name.trim().slice(0, 200) : "") || "사용자";

async function json(res: Response) {
  if (!res.ok) throw new Error(`oauth_http_${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

// 인가 코드를 토큰으로 교환하고, 제공자 API로 고유 식별자를 확인한다. 이메일·핸들은 사용하지 않는다.
export async function exchangeIdentity(provider: OAuthProviderId, input: { code: string; verifier: string; redirectUri: string }): Promise<OAuthIdentity> {
  const s = SETTINGS[provider];
  const clientId = s.clientId() ?? "";
  const clientSecret = s.clientSecret() ?? "";
  const body = new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: input.redirectUri, code_verifier: input.verifier, client_id: clientId });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (provider === "twitter") headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  else body.set("client_secret", clientSecret);

  const token = await json(await fetch(s.tokenUrl, { method: "POST", headers, body, signal: AbortSignal.timeout(10_000) }));
  const accessToken = token.access_token;
  if (typeof accessToken !== "string") throw new Error("oauth_no_token");
  const auth = { Authorization: `Bearer ${accessToken}`, Accept: "application/json" };

  if (provider === "google") {
    const info = await json(await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: auth, signal: AbortSignal.timeout(10_000) }));
    const subject = String(info.sub ?? "");
    if (!SUBJECT.test(subject)) throw new Error("oauth_bad_subject");
    return { subject, displayName: clean(info.name) };
  }
  if (provider === "github") {
    // 이메일·로그인 핸들은 쓰지 않고 숫자 ID만 subject로 쓴다.
    const user = await json(await fetch("https://api.github.com/user", { headers: { ...auth, "User-Agent": "crowdians-web" }, signal: AbortSignal.timeout(10_000) }));
    const subject = String(user.id ?? "");
    if (!SUBJECT.test(subject)) throw new Error("oauth_bad_subject");
    return { subject, displayName: clean(user.name) };
  }
  const me = (await json(await fetch("https://api.x.com/2/users/me", { headers: auth, signal: AbortSignal.timeout(10_000) }))).data as Record<string, unknown> | undefined;
  const subject = String(me?.id ?? "");
  if (!SUBJECT.test(subject)) throw new Error("oauth_bad_subject");
  return { subject, displayName: clean(me?.name) };
}

// GitHub 저장소 연결: 커밋 메타데이터를 읽으려면 비공개 저장소까지 읽는 repo 범위가 필요하다.
export const GITHUB_CONNECT_SCOPE = "read:user repo";
export const GITHUB_TOKEN_COOKIE = "githubToken";
/** GitHub 토큰은 GitHub 연결 BFF 경로로만 전송한다(브라우저 스크립트는 읽지 못한다). */
export const GITHUB_COOKIE_PATH = "/api/connections/github";

// 인가 코드를 GitHub 액세스 토큰으로 교환한다. 토큰은 호출한 쪽이 HttpOnly 쿠키로만 보관한다.
export async function exchangeGithubToken(input: { code: string; verifier: string; redirectUri: string }): Promise<string> {
  const s = SETTINGS.github;
  const body = new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: input.redirectUri, code_verifier: input.verifier, client_id: s.clientId() ?? "", client_secret: s.clientSecret() ?? "" });
  const token = await json(await fetch(s.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body, signal: AbortSignal.timeout(10_000) }));
  if (typeof token.access_token !== "string") throw new Error("oauth_no_token");
  return token.access_token;
}
