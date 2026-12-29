import { randomUUID } from "node:crypto";
import { confirm, selectOne, withQuestions } from "./prompts.mjs";
import { UserError, uuid } from "./api.mjs";
import { authenticated, identity, LoginRequired } from "./login.mjs";
import { chooseRepository } from "./credentials.mjs";
import { clean } from "./output.mjs";
import { hash } from "./project.mjs";

async function targets(apiUrl, send, cursor, name) {
  const key = randomUUID();
  const url = new URL(apiUrl + "/client/repositories");
  if (cursor) url.searchParams.set("cursor", uuid(cursor));
  const response = await send(token => fetch(url.href, {
    method: name ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, ...(name && {
      "Content-Type": "application/json", "Idempotency-Key": key,
    }) },
    body: name ? JSON.stringify({ name }) : undefined,
    redirect: "error", signal: AbortSignal.timeout(15000),
  }));
  if (!response.ok) throw new UserError("Could not access repositories (HTTP " + response.status + ")");
  return response.json();
}

const label = item => clean(item.name) + " (" + uuid(item.id) + ")";

export async function chooseTarget(rows, canCreate, optional = false, io) {
  if (optional && !rows.length && !canCreate) {
    (io?.output ?? process.stderr).write("No repositories available to link. Continuing locally.\n");
    return null;
  }
  const choices = rows.map(label);
  if (canCreate) choices.push("+ Create new private repository");
  if (optional) choices.push("Skip (link later with crowdians link)");
  if (!choices.length) throw new UserError("Create a repository on the web or check your access permissions.");
  const index = await selectOne("Choose a repository to link to this folder", choices, io);
  if (index < rows.length) return rows[index];
  if (!canCreate || index !== rows.length) return null;
  return withQuestions(async ask => {
    const name = await ask("Repository name: ");
    if (!name || [...name].length > 50 || clean(name) !== name)
      throw new UserError("Enter a repository name with 1 to 50 characters.");
    const repeated = await ask(`To create the private repository "${name}", retype its name: `);
    if (repeated !== name) throw new UserError("Names do not match. Repository creation canceled.");
    return { name };
  }, io);
}

async function repositoryRows(apiUrl, send, id) {
  const rows = [];
  let cursor;
  do {
    const page = await targets(apiUrl, send, cursor);
    rows.push(...page.items);
    if (id && page.items.some(row => row.id === id)) break;
    cursor = page.next_cursor;
  } while (cursor);
  return rows;
}

export async function listRepositories(apiUrl, repository) {
  const me = await identity(apiUrl, repository);
  const send = authenticated(apiUrl, repository, uuid(me.user_id));
  const rows = await repositoryRows(apiUrl, send);
  return { items: rows.map(row => ({ id: uuid(row.id), name: row.name })) };
}

// Check the actual grant and target before opening a browser. A network failure
// must never be treated as permission to replace a working connection.
export async function reusableLogin(apiUrl, repository, target) {
  if (process.env.CROWDIANS_CLI_TOKEN) return;
  const slot = chooseRepository(apiUrl, target ?? repository, { forLogin: true });
  if (slot === undefined) return;
  try {
    const me = await identity(apiUrl, slot);
    if (target) {
      const send = authenticated(apiUrl, slot, uuid(me.user_id));
      const rows = await repositoryRows(apiUrl, send, target);
      if (!rows.some(row => row.id === target)) return;
    }
    return { ...me, reused: true };
  } catch (error) {
    if (!(error instanceof LoginRequired)) throw error;
  }
}

export async function initialRepository(apiUrl, id, owner, optional = false) {
  if (!id && !(process.stdin.isTTY && process.stderr.isTTY && process.stdout.isTTY))
    throw new UserError("Non-interactive linking requires a repository UUID. Run crowdians link <UUID>.");
  const me = await identity(apiUrl, id);
  const user_id = uuid(me.user_id);
  if (owner && owner !== user_id) throw new UserError("Sign in with the account that linked this project. Run crowdians login --reauthorize.");
  const send = authenticated(apiUrl, id, user_id);
  const rows = await repositoryRows(apiUrl, send, id && uuid(id));
  let item = id && rows.find(row => row.id === uuid(id));
  if (id && !item) throw new UserError("This repository was deleted or you do not have access to it.");
  if (!id) {
    item = await chooseTarget(rows, me.repository_scope === "account" &&
      me.scopes.includes("repositories:create"), optional);
    if (!item) return null;
    if (!item.id) item = await targets(apiUrl, send, null, item.name);
  }
  return { user_id, repository: uuid(item.id), repository_name: item.name };
}

export async function verifyTarget(apiUrl, state) {
  const target = await initialRepository(apiUrl, state.repository, state.user_id);
  return { user_id: target.user_id, label: label({name: target.repository_name, id: target.repository}) };
}

export function checkSwitch(state) {
  if (state.bundle || Object.values(state.drafts).some(draft => draft.batchSize))
    throw new UserError("Sync or retry unconfirmed submissions before switching repositories.");
}

export async function confirmSwitch(state, target, { changed, previousApiUrl, apiUrl }) {
  if (!process.stdin.isTTY || !process.stderr.isTTY || !process.stdout.isTTY)
    throw new UserError("Confirm the repository switch in an interactive terminal.");
  const servers = changed ? `Switch API servers · ${clean(previousApiUrl)} → ${clean(apiUrl)}\n` : "";
  const approved = await confirm(
    servers + "Switch repositories · " + clean(state.repository_name || state.repository) + " → " +
    label({name: target.repository_name, id: target.repository}) +
    "\nUnsent drafts will go to the new repository when you submit them. Edits to existing documents will become new drafts. Links to documents in the previous repository will be removed. Switch repositories?", false);
  if (!approved) throw new UserError("Repository switch canceled.");
}

export function switchTarget(state, target, { apiUrl, previousApiUrl = apiUrl }) {
  checkSwitch(state);
  const archives = state.archives ??= {};
  const previousServer = hash(previousApiUrl);
  // UUID-only archives predate server switching and belong to the original API.
  for (const key of Object.keys(archives)) {
    if (key.includes(":")) continue;
    archives[previousServer + ":" + key] = archives[key];
    delete archives[key];
  }
  const previous = archives[previousServer + ":" + state.repository] = {
    history: state.history, receipts: state.receipts, deleted: state.deleted, hidden: state.hidden, drafts: {},
  };
  const nextKey = hash(apiUrl) + ":" + target.repository;
  const active = archives[nextKey] ?? { history: {}, receipts: {}, deleted: {}, hidden: {}, drafts: {} };
  delete archives[nextKey];
  const moving = new Map();
  for (const id of Object.keys(state.drafts)) {
    if (state.deleted[id]) previous.drafts[id] = state.drafts[id];
    else moving.set(id, state.receipts[id] || active.history[id] ? randomUUID() : id);
  }
  for (const [id, next] of moving) {
    const draft = state.drafts[id];
    if (next !== id) draft.revisions[0].parent_id = null;
    for (const revision of draft.revisions) {
      revision.links = revision.links.filter(link => moving.has(link.target_document_id))
        .map(link => ({...link,target_document_id:moving.get(link.target_document_id)}));
    }
    active.drafts[next] = draft;
  }
  Object.assign(state, active, target);
}
