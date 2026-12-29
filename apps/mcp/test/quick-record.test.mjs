import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createTools } from "../server.mjs";

const write = "candidates:submit";
const read = "documents:read";
const origin = "https://review.example.invalid";
const candidate = { title: "Reminder", markdown: "Run the trial for two weeks." };

async function connect(t, scopes, destination, submitBundle) {
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const server = createTools(null, {
    forRepository(id) {
      assert.equal(id, destination);
      return { submitBundle };
    },
    list() { assert.fail("quick recording must not list repositories"); },
  }, new Set(scopes), new Map(), "unknown", randomUUID(), null, origin, destination);
  const client = new Client({ name: "test", version: "1.0.0" });
  t.after(() => client.close());
  await server.connect(remote);
  await client.connect(local);
  return client;
}

test("one quick tool sends a stable batch to the approved inbox and returns a small receipt", async t => {
  const repo = randomUUID();
  const saved = new Map();
  const client = await connect(t, [write], repo, async body => {
    if (saved.has(body.submission_id)) assert.deepEqual(body, saved.get(body.submission_id));
    saved.set(body.submission_id, body);
    return { submission_id: body.submission_id, state: "pending", candidate_ids: { 1: randomUUID() } };
  });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ["record_conversation"]);
  assert.equal(tools[0].annotations.readOnlyHint, false);
  assert.match(client.getInstructions(), /기록해줘.*한 번.*한 문장.*검토 링크/);
  assert.match(client.getInstructions(), /기록해줘.*직접 기록 요청.*미리보기.*타 저장소.*정정.*비밀값.*인용문/);
  assert.ok(tools[0].annotations.title);
  assert.match(tools[0].description, /기본 저장소.*검토.*후보 수/);
  assert.doesNotMatch(tools[0].description, /하세요|마세요|한 문장/);
  assert.ok(Buffer.byteLength(client.getInstructions() + JSON.stringify({ tools })) < 2000);
  assert.doesNotMatch(client.getInstructions(), /list_repositories|preview_candidates|submit_candidates/);
  const id = randomUUID();
  const args = { idempotency_key: id.toUpperCase(), candidates: [candidate, { title: "Measure", markdown: "Check later." }] };
  for (let i = 0; i < 2; i++) {
    const result = await client.callTool({ name: "record_conversation", arguments: args });
    assert.ok(!result.isError);
    assert.deepEqual(JSON.parse(result.content[0].text), {
      count: 2, review_url: origin + "/review?submission_id=" + id,
    });
  }
  assert.equal(saved.size, 1);
  assert.deepEqual(saved.get(id).candidates.map(c => c.key), ["1", "2"]);
});

test("no quick recording without both explicit consent and submission rights", async t => {
  for (const [scopes, id] of [[[write], undefined], [[read], randomUUID()]]) {
    const client = await connect(t, scopes, id);
    const names = (await client.listTools()).tools.map(tool => tool.name);
    assert.ok(!names.includes("record_conversation"));
    assert.equal(names.includes("preview_candidates"), scopes.includes(write));
    assert.equal(names.includes("submit_candidates"), scopes.includes(write));
  }
  const mixed = await connect(t, [read, write], randomUUID());
  const names = (await mixed.listTools()).tools.map(tool => tool.name);
  assert.deepEqual(names.sort(), ["list_repositories", "read_document", "record_conversation", "search_documents"]);
});

test("quick recording rejects wrong fields, personal data, empty or oversized input before sending", async t => {
  let calls = 0;
  const client = await connect(t, [write], randomUUID(), async () => { calls++; });
  const args = { idempotency_key: randomUUID(), candidates: [candidate] };
  for (const overrides of [
    { repository_id: randomUUID() }, { idempotency_key: "" }, { candidates: [] },
    { candidates: Array(11).fill(candidate) },
    { candidates: [{ ...candidate, markdown: "   " }] },
    { candidates: [{ ...candidate, markdown: "address@example.invalid" }] },
    { candidates: [{ ...candidate, markdown: '{"role":"user"}' }] },
    { candidates: Array(4).fill({ ...candidate, markdown: "가".repeat(9500) }) },
  ]) {
    const result = await client.callTool({ name: "record_conversation", arguments: { ...args, ...overrides } });
    assert.ok(result.isError);
  }
  assert.equal(calls, 0);
});

test("lost response points to the inbox and a manual retry preserves the request", async t => {
  const requests = [];
  const client = await connect(t, [write], randomUUID(), async body => {
    requests.push(body);
    if (requests.length === 1) throw new DOMException("untrusted upstream detail", "TimeoutError");
    return { submission_id: body.submission_id, state: "pending", candidate_ids: { 1: randomUUID() } };
  });
  const id = randomUUID();
  const call = () => client.callTool({
    name: "record_conversation",
    arguments: { idempotency_key: id, candidates: [candidate] },
  });
  const first = await call();
  assert.equal(first.isError, true);
  assert.equal(requests.length, 1);
  assert.match(first.content[0].text, /검토함/);
  assert.ok(first.content[0].text.endsWith(origin + "/review"));
  assert.doesNotMatch(first.content[0].text, /untrusted upstream detail|submission_id/);
  const retry = await call();
  assert.deepEqual(requests[1], requests[0]);
  assert.equal(JSON.parse(retry.content[0].text).review_url, origin + "/review?submission_id=" + id);
});
