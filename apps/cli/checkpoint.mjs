import { commitTitle, UserError, uuid } from "./api.mjs";
import { commitSubject, hash, verifiedCommit } from "./project.mjs";

// Keep session identifiers local and separate from revisions sent to the API.
export function checkpointOwner(agent, env = process.env) {
  const session = env.CROWDIANS_SESSION_ID || (
    agent === "codex" ? env.CODEX_THREAD_ID || env.CODEX_SESSION_ID :
    agent === "claude-code" ? env.CLAUDE_CODE_SESSION_ID || env.CLAUDE_SESSION_ID :
    agent === "antigravity" ? env.ANTIGRAVITY_CONVERSATION_ID : undefined
  );
  return session ? hash(agent + ":" + session) : undefined;
}

export function attachCommit(draft) {
  // Only the prefix sent in the pending request is immutable.
  if (!draft.commit || !draft.commitConfirmed || draft.revisions.length <= (draft.batchSize ?? 0)) return;
  const { commit_id, url } = draft.commit;
  const commits = draft.revisions.at(-1).commits;
  if (commits.some(item => item.commit_id === commit_id)) return;
  if (commits.length >= 20) throw new UserError("A revision can have at most 20 commits.");
  // Read the title again. Earlier clients stored more than the first line.
  const title = commitTitle(commitSubject(commit_id));
  commits.push({ commit_id, ...(title && { title }), ...(url && { github_repository_url: url.split("/commit/")[0] }) });
}

export function setCommit(draft, selected) {
  attachCommit(draft);
  draft.commit = selected;
  draft.commitConfirmed = true;
  draft.checkpointHead = draft.revisions.at(-1).id;
  delete draft.suggestedCommit;
  attachCommit(draft);
}

export function checkpoint(state, args, agent, resolve, frozen, worktree) {
  const owner = checkpointOwner(agent);
  const automated = agent !== "unknown" || !!owner;
  if (automated && !owner)
    throw new UserError("Use the same CROWDIANS_SESSION_ID for save and checkpoint in this conversation.");
  const eligible = (id, draft) => draft && !state.deleted[id] && !draft.batchSize && !frozen(id)
    && draft.worktree === worktree && draft.checkpointOwner === owner
    && (owner || (draft.revisions.at(-1).agent ?? draft.agent ?? "unknown") === "unknown");

  if (args[0] === "--pending" && args.length === 1) {
    return Object.entries(state.drafts).flatMap(([id, draft]) => {
      if (!eligible(id, draft)) return [];
      const item = draft.revisions.at(-1);
      if (item.id === draft.checkpointHead || (!draft.checkpointHead && draft.commitConfirmed)) return [];
      return [{ id, head_id: item.id, title: item.title }];
    });
  }
  if (args.length < 2) throw new UserError("Use checkpoint --pending or checkpoint <hash> <ID>@<head_id> ...");
  const selected = verifiedCommit(args[0]);
  const targets = new Map();
  for (const value of args.slice(1)) {
    const [key, expected, ...rest] = value.split("@");
    const id = resolve(key);
    const draft = state.drafts[id];
    if (!eligible(id, draft)) throw new UserError("Choose an unsent, editable draft from this session.");
    if (targets.has(id) || rest.length || (automated && !expected))
      throw new UserError("Use distinct draft IDs with their current revisions: <ID>@<head_id>.");
    if (expected !== undefined && uuid(expected) !== draft.revisions.at(-1).id)
      throw new UserError("Revision mismatch. Check the latest draft before linking a commit.");
    targets.set(id, draft);
  }
  // The caller persists all changes together under the project lock.
  for (const draft of targets.values()) setCommit(draft, selected);
  return { commit_id: selected.commit_id, ids: [...targets.keys()] };
}
