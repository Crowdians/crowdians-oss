import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chooseTarget, switchTarget } from "../targets.mjs";
import { terminal } from "./terminal.mjs";

test("link chooses by number and requires a repeated name for a private repository", async () => {
  const row = { id: randomUUID(), name: "project" };
  const ask = (rows, create, ...answers) => chooseTarget(rows, create, false, terminal(...answers));
  assert.equal(await ask([row], false, "1"), row);
  await assert.rejects(ask([], false), /Create a repository on the web/);
  await assert.rejects(ask([], true, "1", "project", "other"), /Names do not match.*canceled/);
  assert.deepEqual(await ask([], true, "1", " project ", "project"), { name: "project" });
});

test("switch keeps drafts together and isolates old history and ambiguous sends", () => {
  const a=randomUUID(), b=randomUUID(), first=randomUUID(), second=randomUUID();
  const endpoints = { apiUrl: "https://api.example.test/api/v1" };
  const draft = links => ({ revisions: [{ parent_id: null, links }] });
  const state = {
    repository:a, history:{[first]:[]}, hidden:{}, deleted:{}, receipts:{[first]:{}},
    drafts:{[first]:draft([]),[second]:draft([{target_document_id:first}])},
    archives: { [b]: { history:{}, receipts:{}, hidden:{}, deleted:{[randomUUID()]:"deleted"}, drafts:{} } },
  };
  const next = {repository:b};
  assert.throws(()=>switchTarget({...state,bundle:{}},next,endpoints),/unconfirmed submissions/);
  state.drafts[first].batchSize=1;
  assert.throws(()=>switchTarget(state,next,endpoints),/unconfirmed submissions/);
  delete state.drafts[first].batchSize;
  switchTarget(state,next,endpoints);
  assert.equal(Object.keys(state.deleted).length,1);
  assert.deepEqual(state.receipts,{});
  const moved=state.drafts[second].revisions[0].links[0].target_document_id;
  assert.notEqual(moved,first);
  assert.ok(state.drafts[moved]);
  switchTarget(state,{repository:a},endpoints);
  assert.ok(state.receipts[first]);
  assert.ok(state.drafts[moved]);
});

test("init continues locally without prompting when no target can be chosen or created", async () => {
  const io = terminal();
  assert.equal(await chooseTarget([], false, true, io), null);
  assert.match(io.text(), /No repositories available to link. Continuing locally/);
  assert.doesNotMatch(io.text(), /Choose|Skip/);
});

test("init still offers skip when a repository can be chosen or created", async () => {
  const rows = [{ id: randomUUID(), name: "project" }];
  assert.equal(await chooseTarget(rows, false, true, terminal("2")), null);
  assert.equal(await chooseTarget([], true, true, terminal("2")), null);
});
