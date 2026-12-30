import { test } from "node:test";
import assert from "node:assert/strict";
import { webOrigin } from "../api.mjs";
import { format, localId } from "../output.mjs";

const id = "abc01234-1111-4444-aaaa-000000000000";
const row = { id, title: "배송비 안내", state: "local", saved_at: new Date().toISOString() };
const terminal = { tty: true, color: false, columns: 80 };

test("recording scope and pause status explain local storage and agent access", () => {
  const mode = format("mode", { mode: "auto", scope: "extended", paused: true }, terminal);
  assert.match(mode, /extended.*paused/);
  assert.match(mode, /crowdians notes.*share excerpts/);
  assert.match(format("mode", { mode: "auto", paused: true, pausedBy: "unidentified" }, terminal), /resume --all/);
  assert.match(format("resume", { paused: true, scope: "project" }, terminal), /outside the agent/);
  assert.match(format("pause", { paused: true, scope: "session" }, terminal), /paused.*session/);
  assert.equal(format("mode", { mode: "auto" }, terminal), "Recording mode · auto");
});

test("TTY table aligns Korean and ASCII, keeps unclassified data honest and strips controls", () => {
  const rows = [row, { ...row, title: "Test\x1b[2J\n", state: "pending" }];
  const output = format("list", rows, terminal);
  assert.match(output, /^ID +Title +Status +Saved/);
  assert.match(output, /abc01234 +배송비 안내 +Unsent +just now/);
  assert.doesNotMatch(output, /Type|Unclassified/);
  assert.match(output, /Test +Pending/);
  assert.doesNotMatch(output, /\x1b/);
  assert.equal(output.split("\n").length, 4);
  assert.match(output, /crowdians sync.*crowdians read.*once registered/);
  assert.match(format("find", [{ ...row, title: "가".repeat(90) }], terminal), /…/);
  assert.match(format("list", [], terminal), /No items to display/);
  assert.match(format("list", [{ ...row, state: "registered" }], terminal), /Registered +just now/);
});

test("pending hints appear only in human-readable local output", () => {
  const history = { document_id: id, revisions: [{ ...row, markdown: "Draft" }] };
  const options = { ...terminal, pending: true };
  assert.match(format("show", history, options), /crowdians sync.*crowdians read/);
  assert.doesNotMatch(format("show", history, terminal), /crowdians sync/);
  assert.doesNotMatch(format("list", [row], terminal), /crowdians sync/);
  for (const [command, data] of [["show", history], ["list", [{ ...row, state: "pending" }]]]) {
    for (const flags of [{ tty: false }, { json: true }])
      assert.equal(format(command, data, { ...options, ...flags }), JSON.stringify(data, null, 2));
  }
});

test("JSON is unchanged for pipes, explicit --json and hooks, NO_COLOR disables TTY styling", t => {
  const original = process.env.NO_COLOR;
  t.after(() => {
    if (original === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = original;
  });
  for (const command of ["list", "submit", "search", "read", "find", "show"]) {
    assert.equal(format(command, row, { tty: false }), JSON.stringify(row, null, 2));
    assert.equal(format(command, row, { tty: true, json: true }), JSON.stringify(row, null, 2));
  }
  assert.equal(format("hook", row, terminal), JSON.stringify(row, null, 2));
  process.env.NO_COLOR = "1";
  assert.doesNotMatch(format("list", [row], { tty: true }), /\x1b/);
});

test("submission links point to the selected web origin, registered items are not resubmitted", () => {
  const options = { ...terminal, title: row.title, webUrl: webOrigin("https://web.example.test") };
  assert.equal(format("submit", { submission_id: id }, options),
    "Submitted · 배송비 안내 (1 draft)\nReview queue · https://web.example.test/review?submission_id=" + id);
  assert.match(format("submit", { candidate_ids: { a: id, b: id } }, options), /\(2 drafts\)/);
  assert.match(format("submit", { state: "registered" }, options), /Already registered/);
  assert.equal(webOrigin(undefined, "http://127.0.0.1:8000/api/v1"), "http://localhost:3000");
  assert.equal(webOrigin(undefined, "https://api.crowdians.com/api/v1"), "https://crowdians.com");
  for (const web of ["javascript:bad", "http://web.example.test", "https://web.example.test/?code=test", undefined]) {
    const webUrl = webOrigin(web, "https://api.example.test");
    assert.match(format("submit", {}, { ...options, webUrl }), /Open the review queue on the web/);
  }
});

test("short IDs resolve only unique local matches including submitted records", () => {
  const state = { drafts: {}, history: { [id]: [] }, receipts: { [id]: {} }, deleted: {} };
  assert.equal(localId("ABC01234", state), id);
  assert.throws(() => localId("11111111", state), /No local record/);
  state.drafts[id.replace("1111", "2222")] = {};
  assert.throws(() => localId("abc01234", state), /ambiguous/);
  assert.equal(localId(id, state), id);
});

test("remote search provides the full UUID for read and details keep Markdown lines", () => {
  const item = { document_id: id, revision_id: id, type: "decision", title: row.title, markdown: "첫 줄\n두 번째 줄" };
  const output = format("search", { items: [item] }, terminal);
  assert.ok(output.includes(id) && output.includes("Decision"));
  assert.equal(format("search", { items: [] }, terminal), "No results found.");
  assert.ok(format("read", item, terminal).includes(item.markdown));
  assert.ok(format("show", { document_id: id, revisions: [{ ...item, id }] }, terminal).includes(item.markdown));
});

test("preview waits for affirmative confirmation and refuses pipes", async () => {
  const { PassThrough } = await import("node:stream");
  const { confirmSubmission } = await import("../confirm.mjs");
  const draft = { revisions: [{ title: "제목", markdown: "본문", links: [], commits: [{ commit_id: "abc123", title: "커밋 제목" }] }] };
  await assert.rejects(confirmSubmission(id, [draft], {}), /--yes/);
  for (const answer of ["", "n", "y"]) {
    const input = new PassThrough(), out = new PassThrough();
    input.isTTY = out.isTTY = true;
    const result = confirmSubmission(id, [draft], input, out, out);
    assert.match(out.read().toString(), /제목\n본문\nCommit · abc123 커밋 제목\n[\s\S]*Submit for review\? \[y\/N\]/);
    input.end(answer + "\n");
    if (answer === "y") await result;
    else await assert.rejects(result, /Submission canceled/);
  }
});

test("setup and local actions have safe terminal summaries and unchanged JSON", () => {
  for (const [command, data, pattern] of [
    ["init", { root: "project", repository: id, agents: ["claude", "codex"] }, /Initialized.*project[\s\S]*Claude Code, Codex/],
    ["login", { display_name: "Test", repository_scope: "selected", scopes: ["documents:read"] }, /Signed in · Test · Selected repositories only · documents:read/],
    ["whoami", { display_name: "Test\x1b[2J", repository_scope: "account", scopes: ["documents:read"] }, /Test · All repositories[\s\S]*documents:read/],
    ["logout", { revoked: true, message: "Unset CROWDIANS_CLI_TOKEN in your environment." }, /Signed out\.\nUnset CROWDIANS_CLI_TOKEN/],
    ["link", { repository: id, repository_name: "Example" }, /Repository · Example/],
    ["link", { repository: null }, /No repository linked/],
    ["agent", { agent: "codex", enabled: false }, /Codex recording hook disabled/],
    ["agent", { agents: [] }, /Automatic recording hooks · None/],
    ["save", { id, head_id: id }, /Draft saved.*abc01234/],
    ["save", { id, head_id: id, unchanged: true }, /Draft unchanged/],
    ["discard", { discarded: id }, /Draft discarded.*abc01234/],
    ["sync", { [id]: "discarded" }, /abc01234 +Discarded/],
    ["sync", {}, /Nothing to sync/],
  ]) {
    const output = format(command, data, terminal);
    assert.match(output, pattern);
    assert.doesNotMatch(output, /\x1b|[{}]/);
    assert.equal(format(command, data, { tty: false }), JSON.stringify(data, null, 2));
    assert.equal(format(command, data, { tty: true, json: true }), JSON.stringify(data, null, 2));
  }
});

test("hook setup guidance covers only the selected agents in human output", () => {
  const init = { root: "/project", agents: ["codex", "claude"] };
  const add = { agent: "codex", enabled: true };
  const combined = format("init", init, terminal);
  assert.match(format("init", init, { ...terminal, recordMode: "auto" }), /\nGlobal recording mode · auto \(change: crowdians mode suggest \| off\)/);
  assert.match(format("init", { root: "/project", agents: [] }, { ...terminal, recordMode: "auto" }), /Automatic recording is OFF.*decisions will NOT be captured automatically/);
  assert.doesNotMatch(format("init", { root: "/project", agents: [] }, { ...terminal, recordMode: "auto" }), /Global recording mode · auto/);
  assert.match(format("link", { root: "/project", repository: id, repository_name: "Example", agents: [] }, { ...terminal, recordMode: "auto" }), /Automatic recording is OFF/);
  assert.match(format("list", [row], { ...terminal, hookWarning: "⚠ No AI agent connected" }), /⚠ No AI agent connected$/);
  assert.equal(format("list", [row], { tty: false, hookWarning: "⚠ No AI agent connected" }), JSON.stringify([row], null, 2));
  assert.equal(format("list", [row], { tty: true, json: true, hookWarning: "⚠ No AI agent connected" }), JSON.stringify([row], null, 2));
  assert.match(combined, /Enable Hooks in Codex settings & trust this folder in both apps/);
  for (const message of [combined, format("agent", add, terminal), format("agent", { agents: ["codex"] }, terminal)])
    assert.match(message, /crowdians hook codex \(UserPromptSubmit, Stop\).*\/hooks[\s\S]*doctor --check-codex/);
  assert.doesNotMatch(format("agent", { agent: "claude", enabled: true }, terminal), /check-codex/);
  assert.match(combined, /\nExisting project\? Ask your agent to import past decisions\.$/);
  assert.doesNotMatch(format("init", { root: "/project" }, terminal), /Existing project/);
  assert.doesNotMatch(format("init", { root: "/project", agents: [] }, { ...terminal, activeAgents: [] }), /Existing project/);
  assert.match(format("init", { root: "/project" }, { ...terminal, activeAgents: ["claude"] }), /\nExisting project\?/);
  assert.doesNotMatch(format("agent", add, terminal), /Existing project/);
  assert.match(format("agent", add, terminal), /Enable Hooks in Codex settings & trust this folder/);
  assert.match(format("agent", { agent: "claude", enabled: true }, terminal), /Next \(Claude Code\): Trust this folder/);
  assert.doesNotMatch(format("init", init, { ...terminal, setupAgents: ["claude"] }), /Enable Hooks/);
  assert.doesNotMatch(format("agent", { ...add, enabled: false }, terminal), /Enable Hooks|Trust this folder/);
  assert.doesNotMatch(format("init", { ...init, agents: ["antigravity"] }, terminal), /Enable Hooks|Trust this folder/);
  for (const [command, data] of [["init", init], ["agent", add]]) {
    assert.equal(format(command, data, { ...terminal, json: true }), JSON.stringify(data, null, 2));
    assert.equal(format(command, data, { tty: false }), JSON.stringify(data, null, 2));
  }
});

test("checkpoint output lists revision pairs and all confirmed links without draft text", () => {
  const head_id = "ac001234-1111-4444-aaaa-000000000000";
  const commits = ["a", "b"].map(value => ({ commit_id: value.repeat(40) }));
  const item = { ...row, head_id, commits, markdown: "private body" };
  assert.equal(format("checkpoint", [item], terminal), id + "@" + head_id + " · " + row.title);
  for (const output of [format("list", [item], terminal),
    format("show", { document_id: id, revisions: [item] }, terminal)]) {
    for (const entry of commits) assert.ok(output.includes(entry.commit_id));
  }
});

test("show labels each revision with its own confirmed commits and suggests only on the latest", () => {
  const first = { commit_id: "abc123" };
  const second = { commit_id: "def456" };
  const revisions = [
    { ...row, title: "First", markdown: "before", commits: [first] },
    { ...row, title: "Second", markdown: "after", commits: [first, second] },
  ];
  const history = { document_id: id, revisions, local_commit: second };
  const [before, after] = format("show", history, terminal).split("\n\n");
  assert.match(before, /First\n  Confirmed commit · abc123\nDocument/);
  assert.match(after, /Second\n  Confirmed commit · abc123\n  Confirmed commit · def456\nDocument/);
  const suggested = format("show", { document_id: id, suggestedCommit: second,
    revisions: revisions.map(item => ({ ...item, commits: [] })) }, terminal);
  assert.equal(suggested.match(/Suggested commit/g)?.length, 1);
  assert.match(suggested, /Second\n  Suggested commit · def456/);
});

test("terminal lists repository IDs and appends draft hints to empty searches", () => {
  assert.equal(format("link", { items: [{ id, name: "project" }] }, terminal), "project · " + id);
  assert.match(format("link", { items: [] }, terminal), /Create one on the web/);
  assert.equal(format("search", { items: [] }, { ...terminal, hint: "Check drafts" }), "No results found.\nCheck drafts");
});

test("setup and local save explain privacy and the pending count", () => {
  const init = format("init", { root: "project", agents: ["claude"] }, { tty: true, recordMode: "auto" });
  assert.match(init, /Local drafts only — full chats are never uploaded/);
  assert.match(init, /crowdians mode suggest \| off/);
  const noHooks = format("init", { root: "project", agents: [] }, { tty: true });
  assert.match(noHooks, /Automatic recording is OFF/);
  assert.match(format("save", { id: "a", head_id: "b", unsent: 3 }, { tty: true }), /3 unsent.*crowdians submit/);
});
