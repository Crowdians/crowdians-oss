import {
  mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { checkContent, UserError } from "./api.mjs";
import { hash, localEntry, writeJson } from "./project.mjs";
import { sessionReference } from "./recording.mjs";

const noteId = /^note-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const revisionName = version => String(version).padStart(9, "0") + ".json";
const titleOf = markdown => /^#\s+([^\r\n]+)/m.exec(markdown)?.[1].trim() || "Untitled";
const normalize = title => title.trim().normalize("NFKC").toLowerCase();
const damaged = () => new UserError("Private note history needs repair. Keep a backup before making changes.");

function folder(path, privateOnly = true) {
  if (!localEntry(path, true)) mkdirSync(path, { recursive: true, mode: 0o700 });
  const stat = localEntry(path, true);
  if (process.getuid && (stat.uid !== process.getuid() || stat.mode & (privateOnly ? 0o077 : 0o022)))
    throw new UserError("Check ownership and permissions of the private notes folder. " + path);
}

export function prepareNotes(home, space) {
  folder(home, false);
  const projects = join(home, "projects");
  folder(projects);
  const root = join(projects, space);
  folder(root);
  for (const name of ["notes", "history"]) folder(join(root, name));
  return root;
}

function references(markdown, titles, previous = []) {
  const known = new Map(previous.map(link => [link.ref, link.id]));
  const links = new Map();
  for (const [, raw] of markdown.matchAll(/\[\[([^\[\]|\r\n]+)(?:\|[^\[\]\r\n]*)?\]\]/g)) {
    const ref = normalize(raw);
    // Never retarget a previously resolved link when a title is reused.
    const id = noteId.test(ref) ? ref : known.get(ref) ?? titles.get(ref);
    if (id) links.set(ref, id);
  }
  return Array.from(links, ([ref, id]) => ({ ref, id }));
}

function readFile(path) {
  if (!localEntry(path)) return;
  const data = readFileSync(path);
  const text = data.toString("utf8");
  if (!Buffer.from(text).equals(data)) throw new UserError("Save personal Markdown as UTF-8.");
  return text;
}

function stamp(stat) {
  return [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("/");
}

function readIndex(file) {
  if (!localEntry(file)) return {};
  const text = readFileSync(file, "utf8");
  try {
    const { entries, checksum } = JSON.parse(text);
    if (entries && hash(JSON.stringify(entries)) === checksum) return entries;
  } catch { /* Only the derived cache is disposable. */ }
  return {};
}

function snapshot(dir, name) {
  const text = readFile(join(dir, name));
  let item;
  try { item = JSON.parse(text); } catch { throw damaged(); }
  if (typeof item?.markdown !== "string" || !uuidPattern.test(item.id) ||
      !Number.isInteger(item.version) || revisionName(item.version) !== name ||
      !Number.isFinite(Date.parse(item.saved_at)) || typeof item.protected !== "boolean" ||
      !Array.isArray(item.links) || item.links.some(link => !noteId.test(link?.id) || typeof link.ref !== "string"))
    throw damaged();
  return item;
}

function revisions(dir) {
  if (!localEntry(dir, true)) return [];
  return readdirSync(dir).filter(name => /^\d{9}\.json$/.test(name)).sort();
}

function latest(dir) {
  const names = revisions(dir);
  if (!names.length) return;
  if (names.at(-1) !== revisionName(names.length)) throw damaged();
  return snapshot(dir, names.at(-1));
}

function summary(id, item, stat) {
  const { id: head_id, version, saved_at, agent, kind, markdown, links, protected: manual } = item;
  return { id, head_id, version, saved_at, agent, kind, title: titleOf(markdown),
    protected: manual, markdown, links, stamp: stamp(stat) };
}

// The caller holds the project lock. Markdown and revision snapshots are
// authoritative; losing the cache must never make manual text auto-editable.
export function openNotes(root) {
  const notes = join(root, "notes");
  const history = join(root, "history");
  // Revalidate after the project lock has been released for a prompt.
  for (const dir of [root, notes, history]) {
    if (!localEntry(dir, true)) throw new UserError("Private notes folder missing. Reopen the project before continuing.");
  }
  const index = join(root, "notes-index.json");
  const pathOf = id => join(notes, id + ".md");
  const historyOf = id => join(history, id);
  const cache = readIndex(index);
  let needsPersist = false;
  const entries = new Map();
  const changed = new Map();
  let titles;
  function titleLookup() {
    if (titles) return titles;
    titles = new Map();
    for (const entry of new Map([...entries, ...changed]).values()) {
      const key = normalize(entry.title);
      titles.set(key, titles.has(key) ? null : entry.id);
    }
    return titles;
  }
  const ids = new Set();
  const readableMarkdown = new Set();
  const blocked = new Map();
  function isolate(id, error) {
    if (!(error instanceof UserError) && !["EIO", "EACCES", "EPERM", "ENOENT"].includes(error.code)) throw error;
    blocked.set(id, { id, blocked: true, reason: /sensitive/.test(error.message) ? "sensitive" : "unreadable" });
  }
  const fileNames = readdirSync(notes);
  for (const name of fileNames) {
    const id = name.slice(0, -3);
    if (!name.endsWith(".md") || !noteId.test(id)) continue;
    ids.add(id);
    const path = pathOf(id);
    try {
      const stat = localEntry(path);
      if (!stat) continue;
      const entry = cache[id];
      if (entry?.id === id && entry.stamp === stamp(stat)) {
        entries.set(id, entry);
        continue;
      }
      const markdown = readFile(path);
      if (markdown === undefined) continue;
      const title = titleOf(markdown);
      checkContent(title, markdown, { personal: true });
      readableMarkdown.add(id);
      needsPersist = true;
      const prior = latest(historyOf(id));
      if (prior?.markdown === markdown) entries.set(id, summary(id, prior, stat));
      else changed.set(id, { id, title, markdown, stat, prior });
    } catch (error) {
      isolate(id, error);
    }
  }

  function record(id, markdown, agent, kind, prior, stat) {
    const dir = historyOf(id);
    folder(dir);
    const version = (prior?.version ?? 0) + 1;
    const item = { id: randomUUID(), parent_id: prior?.id ?? null, version, agent, kind,
      saved_at: new Date().toISOString(), protected: agent === "user" || !!prior?.protected,
      markdown, links: markdown.includes("[[") ? references(markdown, titleLookup(), prior?.links) : [] };
    const file = join(dir, revisionName(version));
    if (localEntry(file)) throw damaged();
    writeJson(file, item);
    entries.set(id, summary(id, item, stat));
    return entries.get(id);
  }

  function persist() {
    const data = Object.fromEntries(entries);
    writeJson(index, { entries: data, checksum: hash(JSON.stringify(data)) });
  }

  for (const [id, { markdown, stat, prior }] of changed) {
    try { record(id, markdown, "user", "manual", prior, stat); }
    catch (error) { isolate(id, error); }
  }
  if (needsPersist || Object.keys(cache).length !== entries.size) persist();

  function resolve(value, purpose = "current") {
    const includeMissing = purpose === "delete";
    const candidates = includeMissing ? new Set([...ids, ...readdirSync(history).filter(id => noteId.test(id))]) : ids;
    const prefix = String(value).toLowerCase();
    if (!noteId.test(prefix) && !/^note-[a-f0-9]{8}$/.test(prefix)) throw new UserError("Use a note ID, e.g. note-12345678.");
    const matches = [...candidates].filter(id => id.startsWith(prefix));
    if (matches.length !== 1) throw new UserError("Unknown or ambiguous private note. Check crowdians notes.");
    const [id] = matches;
    // A bad latest snapshot blocks writes but need not hide a healthy earlier revision.
    if (!includeMissing && !entries.has(id) && !(purpose === "revision" && readableMarkdown.has(id)))
      throw new UserError("Blocked private note " + id + ". Inspect its Markdown and history before continuing.");
    return id;
  }

  function revision(id, version) {
    const dir = historyOf(id);
    const name = revisionName(version);
    if (!revisions(dir).includes(name)) throw new UserError("Private revision not found.");
    const item = snapshot(dir, name);
    checkContent(titleOf(item.markdown), item.markdown, { personal: true });
    return item;
  }

  const targets = entry => [...new Set(entry.links.map(link => link.id))]
    .filter(id => id !== entry.id && entries.has(id));
  function related(id, incoming) {
    return incoming ? [...entries.values()].filter(entry => targets(entry).includes(id))
      : targets(entries.get(id)).map(id => entries.get(id));
  }

  function write(id, markdown, agent, kind, previous, automatic, session) {
    const path = pathOf(id);
    const prior = latest(historyOf(id));
    // Re-read both sources immediately before publishing. Never replace a
    // manually edited file, even with a stale or rebuilt search index.
    const temp = path + "." + randomUUID();
    try {
      writeFileSync(temp, markdown, { flag: "wx", mode: 0o600 });
      if (prior?.id !== previous?.head_id || (automatic && prior?.protected) || prior?.markdown !== previous?.markdown ||
          readFile(path) !== previous?.markdown)
        throw new UserError("Personal note changed. Review the latest version before continuing.");
      renameSync(temp, path);
    } finally {
      rmSync(temp, { force: true });
    }
    // An interruption here leaves Markdown intact. On the next scan it is
    // imported as a protected external edit rather than silently replaced.
    const stat = localEntry(path);
    if (!stat || readFile(path) !== markdown) throw new UserError("Personal note changed during save.");
    const entry = record(id, markdown, agent, kind, prior, stat);
    // Keep the optional reference in the disposable index, never in note history.
    if (session) entry.sessionReference = sessionReference(session, id, entry.head_id);
    persist();
    return entry;
  }

  // A confirmation can span other CLI operations and external file edits.
  // Include blocked notes and history-only deletions without parsing their text.
  function deletionKey(id) {
    const dir = historyOf(id);
    const stat = localEntry(pathOf(id));
    return hash(JSON.stringify([entries.get(id)?.head_id, stat && stamp(stat),
      revisions(dir).map(name => {
        const file = localEntry(join(dir, name));
        return [name, file && stamp(file)];
      })]));
  }

  function remove(id) {
    const path = pathOf(id);
    const dir = historyOf(id);
    const entry = entries.get(id);
    if (entry && readFile(path) !== entry.markdown) throw new UserError("Personal note changed. Check it before deleting.");
    const hasHistory = localEntry(dir, true);
    const historyFiles = hasHistory ? readdirSync(dir) : [];
    const temporary = (name, prefix) => name.startsWith(prefix) && uuidPattern.test(name.slice(prefix.length));
    const artifacts = [
      ...readdirSync(notes).filter(name => temporary(name, id + ".md.")).map(name => join(notes, name)),
      ...readdirSync(root).filter(name => temporary(name, "notes-index.json.")).map(name => join(root, name)),
    ];
    for (const name of historyFiles) {
      if (name === ".DS_Store") continue;
      const snapshot = /^(\d{9}\.json)(?:\.(.+))?$/.exec(name);
      if (!snapshot || (snapshot[2] && !uuidPattern.test(snapshot[2])))
        throw new UserError("Unexpected files in " + dir + ". Back up this note before deleting.");
      artifacts.push(join(dir, name));
    }
    const exists = localEntry(path);
    for (const file of artifacts) localEntry(file);
    entries.delete(id);
    persist();
    for (const file of artifacts) unlinkSync(file);
    if (exists) unlinkSync(path);
    if (hasHistory && !readdirSync(dir).length) rmdirSync(dir);
  }

  return { entries, blocked, resolve, related, write, deletionKey, remove, revision, history: id => {
    const dir = historyOf(id);
    return revisions(dir).map(name => snapshot(dir, name));
  } };
}
