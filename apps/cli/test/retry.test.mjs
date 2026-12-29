import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

function workspace(t, mock) {
  const cwd = mkdtempSync(join(tmpdir(), "crowdians-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { REPO: randomUUID(),
    PATH: process.env.PATH,
    CROWDIANS_HOME: cwd,
    CROWDIANS_CLI_TOKEN: randomUUID(),
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
  };
  const run = (args, input = "", code = 0, error) => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(mock), "--import", fileURLToPath(new URL("./mock-targets.mjs", import.meta.url)),
        fileURLToPath(new URL("../cli.mjs", import.meta.url)),
        ...args,
      ],
      { cwd, env, input, encoding: "utf8" },
    );
    assert.equal(result.status, code, result.stderr);
    if (error) assert.match(result.stderr, error);
    if (result.stdout) return JSON.parse(result.stdout);
  };
  run(["link", env.REPO]);
  return { env, run };
}

test("lost receipt freezes the pending batch across further edits", (t) => {
  const { env, run } = workspace(t, String.raw`
    globalThis.fetch=async (url,request)=>{
      if(url.includes("/sync/")) return Response.json({document_id:url.split("/").at(-1),state:process.env.DELETED?"deleted":"missing"});
      const body=JSON.parse(request.body);
      const expected = !process.env.FIRST || body.head_id===process.env.FIRST ? "antigravity" : "codex";
      if(body.agent!==expected || body.revisions[0].agent!==expected) throw Error();
      if(body.revisions.length!==1 || body.head_id!==request.headers['Idempotency-Key']) throw Error();
      if(!process.env.FIRST) return new Response(null,{status:503});
      if(body.head_id===process.env.FIRST && body.base_head_id!==null) throw Error();
      if(body.head_id!==process.env.FIRST && body.base_head_id!==process.env.FIRST) throw Error();
      return Response.json({candidate_id:body.document_id,head_id:body.head_id,state:'pending'});
    };
  `);
  env.CROWDIANS_AGENT = "antigravity";
  const first = run(["save", "one"], "initial");
  delete env.CROWDIANS_AGENT;
  assert.equal(run(["list", "--unsent"]).length, 1);
  run(["submit", first.id, "--yes"], "", 1);
  env.CROWDIANS_AGENT = "codex";
  const second = run(["save", "two", first.id, "--expected-head", first.head_id], "edited");
  env.FIRST = first.head_id;
  assert.equal(run(["submit", first.id, "--yes"]).head_id, second.head_id);
  assert.deepEqual(run(["list", "--unsent"]), []);
  assert.equal(run(["list"])[0].state, "pending");
  assert.equal(run(["show", first.id]).revisions.length, 2);
  assert.equal(run(["find", "edited"]).length, 1);
  env.DELETED = "1";
  assert.deepEqual(run(["list", "--sync"]), []);
  assert.equal(run(["sync"])[first.id], "deleted");
  assert.deepEqual(run(["list"]), []);
  run(["submit", first.id, "--yes"], "", 1);
  assert.ok(run(["cleanup", first.id]).warning);
  assert.equal(run(["cleanup", first.id, "--confirm"]).cleaned, first.id);
  run(["save", "again", first.id], "text", 1);
});

function registeredDocument(t) {
  const { env, run } = workspace(t, `
    globalThis.fetch = async (url, request) => {
      if (url.includes("/sync/")) return Response.json({
        document_id: url.split("/").at(-1), state: process.env.STATE,
        head_id: process.env.HEAD, registered_head_id: process.env.BASE,
      });
      const body = JSON.parse(request.body);
      return Response.json({candidate_id: body.document_id, head_id: body.head_id, state: "pending"});
    };
  `);
  const { id, head_id: base } = run(["save", "Original"], "First version");
  run(["submit", id, "--yes"]);
  env.STATE = "registered";
  env.BASE = env.HEAD = base;
  assert.equal(run(["sync", id])[id], "registered");
  return { env, run, id, base };
}

test("sync: discarding a submitted edit keeps later unsent work and blocks stale submissions", t => {
  const { env, run, id, base } = registeredDocument(t);
  const edit = run(["save", "Submitted", id], "Edited");
  run(["submit", id, "--yes"]);
  const local = run(["save", "Local", id, "--expected-head", edit.head_id], "Unsent");
  env.STATE = "discarded";
  run(["submit", id, "--yes"], "", 1, /discarded.*kept/i);
  assert.equal(readFileSync(local.draft_path, "utf8"), "Unsent");
  assert.equal(run(["list", "--sync", "--unsent"])[0].head_id, local.head_id);
  assert.deepEqual(run(["show", id]).revisions.map(r => r.id), [base, local.head_id]);
  run(["submit", "--all", "--yes"], "", 1, /discarded.*kept/i);
  run(["discard", id, "--yes"]);
  const next = run(["save", "Reviewed", id, "--expected-head", base], "Reconciled");
  assert.equal(run(["submit", id, "--yes"]).head_id, next.head_id);
});

test("sync: a restored web document reappears only after a confirmed live status", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.STATE = "deleted";
  assert.equal(run(["sync", id])[id], "deleted");
  env.STATE = "missing";
  assert.deepEqual(run(["list", "--sync"]), []);
  env.STATE = "registered";
  assert.equal(run(["sync", id])[id], "registered");
  assert.equal(run(["list"])[0].head_id, base);
  run(["cleanup", id, "--confirm"], "", 1, /deleted on the web/);
});

test("sync: list reports the edit head after a web change and prefers unsent local revisions", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.HEAD = env.BASE = randomUUID();
  const [listed] = run(["list", "--sync", "--json"]);
  assert.equal(listed.head_id, env.HEAD);
  run(["save", "Stale", id, "--expected-head", base], "Wrong base", 1, /Revision mismatch/);
  const draft = run(["save", "Next", id, "--expected-head", listed.head_id], "New body");
  assert.equal(run(["show", id]).revisions.at(-1).parent_id, env.HEAD);
  assert.equal(run(["list", "--sync"])[0].head_id, draft.head_id);
});

test("web changes: distinguish local content from the server head before editing", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.HEAD = env.BASE = randomUUID();
  const warning = new RegExp("crowdians read " + id);
  const [listed] = run(["list", "--sync", "--json"], "", 0, warning);
  assert.equal(listed.remote_changed, true);
  assert.equal(listed.local_head_id, base);
  assert.equal(listed.head_id, env.HEAD);
  const shown = run(["show", id], "", 0, warning);
  assert.equal(shown.head_id, base);
  assert.equal(shown.remote_head_id, env.HEAD);
  assert.equal(shown.revisions.at(-1).markdown, "First version");
  run(["save", "Unverified", id], "Wrong base", 1, /--expected-head/);
  const draft = run(["save", "Reviewed", id, "--expected-head", env.HEAD], "Merged", 0, warning);
  const [local] = run(["list"]);
  assert.equal(local.head_id, draft.head_id);
  assert.equal(local.remote_changed, undefined);
});

test("web changes: discarding edits based on a web-only revision preserves earlier local history", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.HEAD = env.BASE = randomUUID();
  run(["sync", id]);
  const edit = run(["save", "Edited", id, "--expected-head", env.HEAD], "New draft");
  run(["save", "Edited again", id, "--expected-head", edit.head_id], "Another change");
  run(["submit", id, "--yes"]);
  env.STATE = "discarded";
  const [listed] = run(["list", "--sync"]);
  assert.equal(listed.head_id, env.HEAD);
  assert.deepEqual(run(["show", id]).revisions.map(rev => rev.id), [base]);
});

test("web changes: sync after cleanup restores editing without recreating erased history", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.STATE = "deleted";
  assert.deepEqual(run(["list", "--sync"], "", 0, /Deleted/), []);
  run(["cleanup", id, "--confirm"]);
  assert.deepEqual(run(["list", "--sync"], "", 0, /^$/), []);
  env.STATE = "missing";
  assert.deepEqual(run(["list", "--sync"], "", 0, /^$/), []);
  env.STATE = "registered";
  assert.equal(run(["sync"])[id], "registered");
  const [listed] = run(["list"]);
  assert.equal(listed.head_id, base);
  assert.equal(listed.revisions, 0);
  assert.deepEqual(run(["find", "Original"]), []);
  run(["show", id], "", 1, /crowdians read/);
  run(["save", "Restored", id, "--expected-head", base], "New draft");
  assert.equal(run(["show", id]).revisions.length, 1);
});

test("web changes: global sync restores legacy cleanup markers but skips discarded candidates", t => {
  const { env, run, id, base } = registeredDocument(t);
  env.STATE = "deleted";
  run(["sync", id]);
  run(["cleanup", id, "--confirm"]);
  const file = join(env.CROWDIANS_HOME, ".crowdians", "state.json");
  const state = JSON.parse(readFileSync(file, "utf8"));
  state.deleted[id] = true;
  state.deleted[randomUUID()] = "discarded";
  writeFileSync(file, JSON.stringify(state));
  env.STATE = "registered";
  assert.deepEqual(run(["sync"]), { [id]: "registered" });
  assert.equal(run(["list"])[0].head_id, base);
});

test("web changes: restoring a document restores unsent Markdown during sync", t => {
  const { env, run, id, base } = registeredDocument(t);
  const local = run(["save", "Local", id, "--expected-head", base], "Unsent");
  env.STATE = "deleted";
  run(["sync", id]);
  env.STATE = "registered";
  assert.equal(run(["sync", id])[id], "registered");
  assert.equal(readFileSync(local.draft_path, "utf8"), "Unsent");
  assert.equal(run(["submit", id, "--yes"]).head_id, local.head_id);
});

test("discarded edits preserve the registered base and failed sync preserves local content", async () => {
  const { synchronize, visibleItems } = await import("../sync.mjs");
  const id = randomUUID(), base = randomUUID(), edit = randomUUID();
  const state = { deleted:{}, hidden:{}, drafts:{}, history: { [id]: [{ id:base },{ id:edit }] },
    receipts: { [id]: { head_id:edit, registered_head_id:base } } };
  await assert.rejects(synchronize(state, id, {status:async () => { throw Error(); }}));
  assert.equal(visibleItems(state,id).length,2);
  await synchronize(state,id,{status:async()=>({document_id:id,head_id:base,registered_head_id:base,state:"discarded"})});
  assert.deepEqual(visibleItems(state,id), [{id:base}]);
  assert.equal(state.history[id].length,2);
});
