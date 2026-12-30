import { randomUUID } from "node:crypto";

export class UserError extends Error {}

export function uuid(value) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value))
    throw new UserError("Enter the full UUID.");
  return value.toLowerCase();
}

const sensitive = /-----BEGIN [\w ]*PRIVATE KEY-----|(?:password|token|api[_-]?key|secret)\s*[:=]\s*["']?\S{6,}|Bearer\s+\S{8,}|(?:sk-|ghp_|github_pat_)[\w-]{16,}|https?:\/\/[^/\s]+@|^\s*\{.*"(?:role|session_id|transcript_path|type)"\s*:/im;

const privateRef = /\bnote-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\b/i;
const privateData = /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s/]+@|\beyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/i;
const headerValue = /\b(set-cookie|cookie|authorization)[ \t]*:[ \t]*([^\r\n]+)/gi;
const email = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi;

function privateContent(text) {
  if (privateData.test(text)) return true;
  for (const [, name, value] of text.matchAll(headerValue)) {
    if (/[=;]/.test(value)) return true;
    if (/^(?:HttpOnly|SameSite|Secure|헤더|header)(?:\s|$)/i.test(value.trim())) continue;
    // Allow Korean prose explaining cookies, never credentials or name/value pairs.
    if (/cookie$/i.test(name) && /^(?:[가-힣]+[ \t]+)+[가-힣]*(?:한다|된다|이다|합니다|됩니다|입니다)[.!]?$/.test(value.trim())) continue;
    return true;
  }
  for (const match of text.matchAll(email)) {
    if (!/^git@/i.test(match[0])) return true;
    const rest = text.slice(match.index + match[0].length);
    if (/^:[\w.-]+\/[\w.-]+/.test(rest)) continue;
    if (!/\bssh:\/\/$/i.test(text.slice(0, match.index)) || !/^(?::\d+)?\/[\w.-]+\/[\w.-]+/.test(rest)) return true;
  }
  return false;
}

export function checkContent(title, markdown, { personal = false, automatic = false } = {}) {
  if (
    !title?.trim() ||
    title.length > 500 ||
    !markdown?.trim() ||
    markdown.length > 500000
  )
    throw new UserError(
      "Enter a title (1-500 characters) and a Markdown body (1-500,000 characters).",
    );
  const text = title + "\n" + markdown;
  if (!personal && privateRef.test(text))
    throw new UserError("Personal note references cannot be saved or submitted as drafts.");
  if (sensitive.test(text) || ((personal || automatic) && privateContent(text)))
    throw new UserError(
      "This draft may contain sensitive data or a session transcript. Remove it before saving or submitting.",
    );
}

// Commit titles leave the device with a submission. Send only the hash when one looks sensitive.
export function commitTitle(title) {
  const text = title?.trim();
  return text && !sensitive.test(text) && !privateRef.test(text) ? [...text].slice(0, 500).join("") : undefined;
}

export function agentKind(value) {
  return ["claude-code", "codex", "antigravity"].includes(value) ? value : "unknown";
}

export function revision(title, markdown, parent_id = null, agent) {
  checkContent(title, markdown);
  return {
    agent: agentKind(agent),
    id: randomUUID(),
    parent_id,
    saved_at: new Date().toISOString(),
    title,
    markdown,
    links: [],
    commits: [],
  };
}

export function submission(document_id, revisions, legacyAgent, { local = false } = {}) {
  const agent = revisions.at(-1).agent ?? legacyAgent;
  // Leave frozen legacy batches unchanged for idempotent retries.
  if (revisions.at(-1).agent) {
    revisions = revisions.map(item => item.agent ? item : {
      ...item, agent: agentKind(legacyAgent),
    });
  }
  return {
    ...(agent ? { agent } : {}),
    document_id,
    base_head_id: revisions[0].parent_id,
    head_id: revisions.at(-1).id,
    // The web can change the parent's origin without changing its revision ID.
    revisions: revisions.map(({ inheritedOrigin, ...item }) => {
      if (inheritedOrigin && !local) delete item.origin_provider;
      return item;
    }),
  };
}

export const DEFAULT_API_URL = "https://api.crowdians.com/api/v1";
export const DEFAULT_WEB_ORIGIN = "https://crowdians.com";

const loopback = host => ["localhost", "127.0.0.1", "[::1]"].includes(host);

export function apiBase(base = process.env.CROWDIANS_API_URL || DEFAULT_API_URL) {
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new UserError("Enter a valid API URL.");
  }
  if (
    url.username ||
    url.password ||
    url.href.includes("?") ||
    url.href.includes("#") ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback(url.hostname)))
  )
    throw new UserError("Use HTTPS for the API URL. HTTP is allowed only on localhost.");
  return url.href.replace(/\/+$/, "");
}

export function webOrigin(web, apiUrl) {
  if (!web) {
    if (loopback(new URL(apiUrl).hostname)) return "http://localhost:3000";
    if (apiUrl === DEFAULT_API_URL) return DEFAULT_WEB_ORIGIN;
    return undefined;
  }
  try {
    return new URL(apiBase(web)).origin;
  } catch {
    // A bad display setting must not prevent a submission.
    return undefined;
  }
}

function sharedReadMessage(error) {
  if (error?.code !== "shared_read_limit_exceeded" ||
      !Number.isSafeInteger(error.limit) || error.limit < 1 ||
      typeof error.reset_at !== "string") return null;
  const reset = new Date(error.reset_at);
  if (!Number.isFinite(reset.getTime())) return null;
  const pad = value => String(value).padStart(2, "0");
  const date = [reset.getFullYear(), pad(reset.getMonth() + 1), pad(reset.getDate())].join("-");
  return `Weekly limit reached for shared document views (${error.limit}). Resets on ${date}.`;
}

export function checkPayloadReferences(payload) {
  if (payload && privateRef.test(payload))
    throw new UserError("Remove personal note references before submission.");
}

export function api(repository, token, base) {
  base = apiBase(base);
  if (!token) throw new UserError("A repository access token is required.");
  const root = "/repositories/" + uuid(repository);
  async function request(path, body) {
    const payload = JSON.stringify(body);
    checkPayloadReferences(payload);
    const headers = path.startsWith(root + "/search?") ? { "Idempotency-Key": randomUUID() } : {};
    if (body) {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = body.head_id ?? body.submission_id;
    }
    const send = access => fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, Authorization: "Bearer " + access },
      body: payload,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const response = await (typeof token === "function" ? token(send) : send(token));
    if (response.status === 429) {
      const payload = await response.json().catch(() => null);
      const message = sharedReadMessage(payload?.error);
      if (message) throw new UserError(message);
    }
    if (!response.ok) {
      const full = response.status === 403 &&
        (await response.json().catch(() => null))?.error?.code === "storage_limit_exceeded";
      const error = new UserError(
        full ? "Storage limit reached. Your draft was not submitted. Free up space on the web, then try again."
          : response.status === 409
          ? "Revision conflict (HTTP 409). Check the latest revision in the web review queue."
          : "API request failed (HTTP " + response.status + ")",
      );
      error.status = response.status;
      error.storageFull = full;
      error.rejected = [400, 403, 404, 409, 413, 422].includes(response.status);
      throw error;
    }
    return response.json();
  }
  return {
    search(q, cursor) {
      if (!q?.trim()) throw new UserError("Enter a search term.");
      if (privateRef.test(q)) throw new UserError("Use crowdians notes show to look up a personal note locally.");
      const params = new URLSearchParams({ q });
      if (cursor) params.set("cursor", cursor);
      return request(root + "/search?" + params);
    },
    read(id) {
      return request("/documents/" + uuid(id) + "?repository_id=" + uuid(repository));
    },
    status(id) {
      return request(root + "/sync/" + uuid(id));
    },
    async submitCLI(body) {
      for (const entry of body.candidates)
        for (const item of entry.revisions) checkContent(item.title, item.markdown);
      const receipt = await request(root + "/submissions/cli-batch", body);
      if (receipt.submission_id !== body.submission_id || receipt.state !== "pending" ||
          body.candidates.some(entry => receipt.candidate_ids?.[entry.document_id] !== entry.document_id))
        throw new UserError("The receipt does not match the submitted batch.");
      return receipt;
    },
    async submitBundle(body) {
      const receipt = await request(root + "/submissions/batch", body);
      if (receipt.submission_id !== body.submission_id || receipt.state !== "pending" ||
          body.candidates.some(item => !uuid(receipt.candidate_ids?.[item.key])))
        throw new UserError("The receipt does not match the submitted batch.");
      return receipt;
    },
    async submit(body) {
      for (const item of body.revisions)
        checkContent(item.title, item.markdown);
      const receipt = await request(root + "/submissions", body);
      if (
        receipt.candidate_id !== body.document_id ||
        receipt.head_id !== body.head_id ||
        receipt.state !== "pending"
      )
        throw new UserError("The receipt does not match the submission.");
      return {
        ...(receipt.submission_id && { submission_id: uuid(receipt.submission_id) }),
        candidate_id: receipt.candidate_id,
        head_id: receipt.head_id,
        state: receipt.state,
      };
    },
  };
}
