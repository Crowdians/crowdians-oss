import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareBundle } from "../bundle.mjs";
import { revision } from "../api.mjs";

test("bundle size includes UTF-8 bytes and never splits over-limit submissions", () => {
  const id = randomUUID();
  const state = { drafts: { [id]: { revisions: [revision("제목", "가".repeat(22000))] } }, deleted: {} };
  assert.throws(() => prepareBundle(state, [id], () => {}), /64 KiB/);
  assert.throws(() => prepareBundle(state, Array.from({length:11}, () => randomUUID())), /1 to 10 distinct unsent drafts/);
});

test("batch omits inherited providers while retaining explicit choices and local history", () => {
  const id = randomUUID();
  const first = { ...revision("A", "first"), origin_provider: "chatgpt" };
  const edit = { ...revision("A", "second", first.id), origin_provider: "chatgpt", inheritedOrigin: true };
  const explicit = { ...revision("A", "third", edit.id), origin_provider: "gemini" };
  const state = { drafts: { [id]: { revisions: [first, edit, explicit] } }, deleted: {} };
  const { revisions } = prepareBundle(state, [id], () => {}).candidates[0];
  assert.equal(revisions[0].origin_provider, "chatgpt");
  assert.ok(!("origin_provider" in revisions[1]));
  assert.ok(!("inheritedOrigin" in revisions[1]));
  assert.equal(revisions[2].origin_provider, "gemini");
  assert.equal(edit.origin_provider, "chatgpt");
});

test("legacy drafts blocked by local checks stay editable before a batch is frozen", () => {
  const id = randomUUID();
  const item = revision("Title", "Body");
  const state = { drafts: { [id]: { revisions: [item] } }, deleted: {} };
  const prepare = () => prepareBundle(state, [id], () => {});
  const note = "note-" + randomUUID();
  item.markdown = note;
  assert.throws(prepare, /personal note/i);
  assert.equal(item.markdown, note);
  item.markdown = "Body";
  item.commits = [{ commit_id: "a".repeat(40), title: note }];
  assert.throws(prepare, /personal note/i);
  assert.equal(state.bundle, undefined);
  assert.equal(item.commits[0].title, note);
  item.commits = [];
  assert.equal(prepare().candidates[0].document_id, id);
});

test("commit titles are dropped only when they push a batch over the limit", () => {
  const id = randomUUID();
  const prepare = size => {
    const item = revision("제목", "본문");
    item.commits = Array.from({ length: 20 }, (_, i) => ({ commit_id: i.toString(16).padStart(40, "0"), title: "가".repeat(size) }));
    const state = { drafts: { [id]: { revisions: [item, { ...item, id: randomUUID(), parent_id: item.id }, { ...item, id: randomUUID() }] } }, deleted: {} };
    const body = prepareBundle(state, [id], () => {});
    assert.equal(state.drafts[id].revisions[0].commits[0].title.length, size);
    return body.candidates[0].revisions.flatMap(entry => entry.commits);
  };
  assert.ok(prepare(50).every(commit => commit.title.length === 50));
  const dropped = prepare(500);
  assert.equal(dropped.length, 60);
  assert.ok(dropped.every(commit => commit.commit_id && !("title" in commit)));
});

test("linked drafts require confirmation, preserve immutable retry and archive atomically", t => {
  const cwd = mkdtempSync(join(tmpdir(), "cli-bundle-"));
  t.after(() => rmSync(cwd, {recursive:true, force:true}));
  const env = {
    REPO: randomUUID(), HOME: cwd, PATH: process.env.PATH, CROWDIANS_CLI_TOKEN: randomUUID(),
    CROWDIANS_HOME: join(cwd, "account"), CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
  };
  const mock = `
    import {readFileSync,writeFileSync,existsSync} from "node:fs";
    globalThis.fetch=async(url,req)=>{
      const body=JSON.parse(req.body);
      if(!url.endsWith("/submissions/cli-batch") || body.submission_id!==req.headers["Idempotency-Key"]) throw Error();
      const source = body.candidates.find(c => c.revisions[0].title === "B");
      if(source?.revisions[0].origin_provider !== "chatgpt" || source.revisions[0].agent !== "codex") throw Error();
      if(!existsSync("receipt")) {
        writeFileSync("receipt",req.body);
        return new Response(null,{status:503});
      }
      if(readFileSync("receipt","utf8")!==req.body) throw Error();
      return Response.json({submission_id:body.submission_id,state:"pending",
        candidate_ids:Object.fromEntries(body.candidates.map(c=>[c.document_id,c.document_id]))});
    };
  `;
  function run(args, input="", error) {
    const p = spawnSync(process.execPath, ["--import","data:text/javascript,"+encodeURIComponent(mock), "--import", fileURLToPath(new URL("./mock-targets.mjs", import.meta.url)),
      fileURLToPath(new URL("../cli.mjs", import.meta.url)), ...args], {cwd, env, input, encoding:"utf8"});
    assert.equal(p.status, error ? 1 : 0, p.stderr);
    if (error) return assert.match(p.stderr, error);
    return JSON.parse(p.stdout);
  }
  run(["link",env.REPO]);
  const a=run(["save","A"],"body").id;
  env.OWNER=randomUUID();
  run(["submit",a,"--yes"],"",/account that linked this project/);
  delete env.OWNER;
  env.CROWDIANS_AGENT = "codex";
  run(["save","--provider","invalid","B"],"second",/Invalid --provider/);
  const saved = run(["save","--provider","chatgpt","B","--link",a.slice(0,8)],"second");
  assert.equal(saved.unsent, 2);
  const b = saved.id;
  assert.equal(run(["show",b]).revisions[0].origin_provider,"chatgpt");
  assert.equal(run(["show",b]).revisions[0].links[0].target_document_id,a);
  run(["submit","--all"],"",/--yes/);
  run(["submit",b,"--yes"],"",/Include the linked unsent drafts/);
  run(["submit","--all","--yes"],"",/--retry/);
  run(["discard",b],"",/--retry/);
  run(["save","new",a],"blocked",/--retry/);
  assert.equal(run(["list","--unsent"]).length,2);
  const result=run(["submit","--retry","--yes"]);
  assert.deepEqual(result.candidate_ids,{[a]:a,[b]:b});
  assert.deepEqual(run(["list","--unsent"]),[]);
  assert.equal(run(["show",a]).revisions.length,1);
});
