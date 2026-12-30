import { mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { revision, UserError, uuid } from "./api.mjs";
import { attachCommit } from "./checkpoint.mjs";
import { hash, localEntry } from "./project.mjs";

export const draftPath = (dir, id) => join(dir, "drafts", uuid(id) + ".md");

// A Markdown body alone cannot recover the title, links, ownership or revision history.
export function diagnoseDraftFiles(dir, state) {
  const folder = join(dir, "drafts");
  const issues = [];
  try {
    const remaining = new Set(localEntry(folder, true)
      ? readdirSync(folder).filter(name => /\.md$/i.test(name)) : []);
    let missing = 0;
    for (const id of Object.keys(state.drafts)) {
      if (state.deleted?.[id]) continue;
      if (!remaining.delete(uuid(id) + ".md")) missing++;
      else localEntry(draftPath(dir, id));
    }
    if (missing) issues.push({ code: "DRAFT_FILE_MISSING",
      action: `${missing} missing Markdown file(s). Run crowdians list to restore them from the index.` });
    if (remaining.size) issues.push({ code: "UNINDEXED_MARKDOWN",
      action: `${remaining.size} unindexed Markdown file(s). Inspect and back up .crowdians/drafts before making repairs.` });
  } catch {
    issues.push({ code: "DRAFT_FILES_UNREADABLE", action: "Check draft IDs, permissions and links in .crowdians/drafts." });
  }
  return issues;
}

export function sameDraftContent(item, title, markdown, links) {
  if (!item || item.title !== title || item.markdown !== markdown || item.links.length !== links.length) return false;
  const targets = new Set(item.links.map(link => link.target_document_id));
  return links.every(link => targets.has(link.target_document_id));
}

export function localSearch(query) {
  const normalize = text => text.normalize("NFC").toLowerCase();
  const terms = normalize(query).trim().split(/\s+/);
  return item => {
    const text = normalize(item.title + "\n" + item.markdown);
    return terms.every(term => text.includes(term));
  };
}

function read(path) {
  return localEntry(path) ? readFileSync(path, "utf8") : undefined;
}

function replace(path, text) {
  const temp = path + "." + randomUUID();
  writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
  renameSync(temp, path);
}

function importEdit(draft, text) {
  const item = draft.revisions.at(-1);
  if (text === undefined || text === item.markdown || hash(text) === draft.fileHash) return false;
  if (!draft.fileHash || draft.fileHash !== hash(item.markdown))
    throw new UserError("Both the index and Markdown changed.");
  const edit = revision(item.title, text, item.id, "unknown");
  attachCommit(draft);
  if (item.origin_provider) {
    edit.origin_provider = item.origin_provider;
    edit.inheritedOrigin = true;
  }
  edit.links = [...item.links];
  edit.commits = [...item.commits];
  if (draft.commitConfirmed) draft.checkpointHead ??= item.id;
  draft.revisions.push(edit);
  delete draft.suggestedCommit;
  draft.fileHash = hash(text);
  return true;
}

// Only immutable payloads are retried. Edits append after their frozen prefix.
export function draftFiles(dir, state) {
  const folder = join(dir, "drafts");
  const snapshots = new Map();
  const errors = new Map();
  const active = id => state.drafts[id] && !state.deleted[id];

  function refresh() {
    const exists = localEntry(folder, true);
    let changed = false;
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (!active(id)) continue;
      const path = draftPath(dir, id);
      try {
        const text = exists ? read(path) : undefined;
        snapshots.set(id, text);
        if (importEdit(draft, text)) changed = true;
      } catch (error) {
        const message = error instanceof UserError ? error.message : "Cannot read Markdown.";
        errors.set(id, new UserError(message + " Review " + path));
        console.error("Warning: %s Review %s", message, path);
      }
    }
    return changed;
  }

  function check(ids) {
    for (const id of ids) {
      if (errors.has(id)) throw errors.get(id);
      if (!snapshots.has(id)) continue;
      localEntry(folder, true);
      const path = draftPath(dir, id);
      if (read(path) !== snapshots.get(id))
        throw new UserError("Markdown changed during this command. Review and retry: " + path);
    }
  }

  function sync() {
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (!active(id) || errors.has(id)) continue;
      const text = draft.revisions.at(-1).markdown;
      if (snapshots.get(id) !== text) {
        check([id]);
        const path = draftPath(dir, id);
        if (!localEntry(folder, true)) mkdirSync(folder, { mode: 0o700 });
        if (!snapshots.has(id) && localEntry(path))
          throw new UserError("An existing draft file needs review: " + path);
        replace(path, text);
        snapshots.set(id, text);
      }
      draft.fileHash = hash(text);
    }
  }

  // A concurrent editor must never prevent receipt persistence or lose its file.
  function removeInactive() {
    for (const [id, text] of snapshots) {
      if (active(id)) continue;
      const path = draftPath(dir, id);
      try {
        localEntry(folder, true);
        if (read(path) !== text) throw new UserError("Changed during submission");
        if (text !== undefined) unlinkSync(path);
      } catch {
        console.error("Warning: unsaved Markdown remains at %s. Review it before deleting.", path);
      }
      snapshots.delete(id);
    }
  }

  return { refresh, check, sync, removeInactive, invalid: id => errors.has(id) };
}
