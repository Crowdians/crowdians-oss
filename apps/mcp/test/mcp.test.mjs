import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createApp, createTools } from "../server.mjs";
import { api } from "../../cli/api.mjs";

export async function connect(t, env, headers = {}) {
  const key = randomUUID();
  const server = createApp({ ...env, CROWDIANS_MCP_CLIENT_KEY: key }).listen(
    0,
    "127.0.0.1",
  );
  try {
    await once(server, "listening");
  } catch (error) {
    if (error.code !== "EPERM" || env.CROWDIANS_API_URL) throw error;
    t.diagnostic("Loopback unavailable, using linked MCP transports");
    return linked(t, env.CROWDIANS_REPOSITORY_ID, env.CROWDIANS_MCP_SCOPES);
  }
  t.after(() => server.close());
  const url = new URL("http://127.0.0.1:" + server.address().port + "/mcp");
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  const client = new Client({ name: "test", version: "1.0.0" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { ...headers, Authorization: "Bearer " + key } },
    }),
  );
  return client;
}

for (const name of ["claude-code", "codex", "antigravity", "instance"]) {
test("MCP author through approval: " + name, async (t) => {
  const id = randomUUID();
  const base = "https://api.example.invalid/api/v1";
  const client = await connect(t, {
    CROWDIANS_REPOSITORY_ID: id,
    CROWDIANS_MCP_TOKEN: randomUUID(),
    CROWDIANS_MCP_SCOPES: "candidates:submit",
    CROWDIANS_API_URL: base,
  }, { "X-Crowdians-Agent": name });
  const original = globalThis.fetch;
  let sent;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url !== base + "/repositories/" + id + "/submissions")
      return original(url, options);
    sent = JSON.parse(options.body);
    return Response.json({candidate_id: sent.document_id, head_id: sent.head_id, state: "pending"});
  });
  const preview = await client.callTool({
    name: "preview_candidate", arguments: {title: "test", markdown: "summary"},
  });
  const { preview_id } = JSON.parse(preview.content[0].text);
  const receipt = await client.callTool({
    name: "submit_candidate", arguments: {preview_id, approved: true},
  });
  assert.ok(!receipt.isError);
  assert.equal(sent.agent, name === "instance" ? "unknown" : name);
  assert.equal(sent.revisions[0].agent, sent.agent);
});
}

async function linked(t, id, scopes, agent) {
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const server = createTools(
    id,
    api(id, randomUUID(), "http://127.0.0.1:8000/api/v1"),
    new Set(scopes.split(",")),
    new Map(),
    agent,
  );
  const client = new Client({ name: "test", version: "1.0.0" });
  t.after(() => client.close());
  await server.connect(remote);
  await client.connect(local);
  return client;
}

test("approved retry reuses exact request and registered documents are readable", async (t) => {
  const id = randomUUID();
  const client = await linked(t, id, "documents:read,candidates:submit", "antigravity");
  let previous;
  const document = {
    document_id: randomUUID(),
    title: "registered",
    markdown: "example",
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/documents/" + document.document_id + "?repository_id=" + id))
      return Response.json(document);
    if (url.endsWith("/repositories/" + id + "/search?q=example"))
      return Response.json({ items: [document], next_cursor: null });
    assert.ok(url.endsWith("/repositories/" + id + "/submissions"));
    const body = JSON.parse(options.body);
    assert.equal(body.agent, "antigravity");
    assert.equal(options.headers["Idempotency-Key"], body.head_id);
    assert.equal(body.revisions[0].markdown, "summary");
    if (!previous) {
      previous = body;
      throw new Error("lost response");
    }
    assert.deepEqual(body, previous);
    return Response.json({
      candidate_id: body.document_id,
      head_id: body.head_id,
      state: "pending",
    });
  });
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError);
    return JSON.parse(result.content[0].text);
  };
  const { preview_id } = await call("preview_candidate", {
    title: "result",
    markdown: "summary",
  });
  const args = { preview_id, approved: true };
  assert.equal(
    (await client.callTool({ name: "submit_candidate", arguments: args }))
      .isError,
    true,
  );
  assert.equal(
    (await call("submit_candidate", args)).candidate_id,
    previous.document_id,
  );
  const results = await call("search_documents", { q: "example" });
  assert.equal(results.items[0].document_id, document.document_id);
  assert.deepEqual(
    await call("read_document", { document_id: document.document_id }),
    document,
  );
});

test("read-only MCP does not advertise submission", async (t) => {
  const client = await connect(t, {
    CROWDIANS_REPOSITORY_ID: randomUUID(),
    CROWDIANS_MCP_TOKEN: randomUUID(),
    CROWDIANS_MCP_SCOPES: "documents:read",
  });
  const { tools } = await client.listTools();
  assert.doesNotMatch(client.getInstructions(), /preview_candidates|submit_candidates/);
  for (const tool of tools) {
    assert.match(tool.description, /Crowdians.*등록/);
    assert.ok(tool.annotations.title);
    assert.doesNotMatch(tool.description, /하세요|마세요/);
  }
  assert.deepEqual(
    tools.map((tool) => tool.name).sort(),
    ["read_document", "search_documents"],
  );
});

test("write-only MCP rejects invalid preview approvals", async (t) => {
  const client = await connect(t, {
    CROWDIANS_REPOSITORY_ID: randomUUID(),
    CROWDIANS_MCP_TOKEN: randomUUID(),
    CROWDIANS_MCP_SCOPES: "candidates:submit",
  });
  assert.deepEqual(
    (await client.listTools()).tools.map((tool) => tool.name).sort(),
    ["preview_candidate", "preview_candidates", "submit_candidate", "submit_candidates"],
  );
  const preview = await client.callTool({
    name: "preview_candidate",
    arguments: { title: "test", markdown: "summary" },
  });
  const { preview_id } = JSON.parse(preview.content[0].text);
  for (const args of [
    { preview_id, approved: false },
    { preview_id: randomUUID(), approved: true },
    { preview_id, approved: true, markdown: "changed" },
  ]) {
    assert.equal(
      (await client.callTool({ name: "submit_candidate", arguments: args }))
        .isError,
      true,
    );
  }
});

test("shared read limit reports its weekly quota and reset date separately from throttling", async (t) => {
  const client = await linked(t, randomUUID(), "documents:read");
  const reset = new Date(2027, 1, 1, 0, 0, 0);
  let code = "shared_read_limit_exceeded";
  t.mock.method(globalThis, "fetch", async () => Response.json({
    error: { code, limit: 20, used: 20, reset_at: reset.toISOString() },
  }, { status: 429 }));
  const read = () => client.callTool({
    name: "read_document", arguments: { document_id: randomUUID() },
  });
  const result = await read();
  assert.equal(result.isError, true);
  assert.equal(result.content[0].text, "Weekly limit reached for shared document views (20). Resets on 2027-02-01.");
  code = "rate_limited";
  const other = await read();
  assert.equal(other.isError, true);
  assert.equal(other.content[0].text, "API request failed (HTTP 429)");
});

test("bundle preview binds approval, grant, repository, digest and tool, once for ten minutes", async t => {
  const repository = randomUUID();
  const previews = new Map();
  const remote = { submitBundle: async body => ({ submission_id:body.submission_id }) };
  async function connectAs(grant, repo = repository) {
    const [a,b] = InMemoryTransport.createLinkedPair();
    const server = createTools(repo,remote,new Set(["candidates:submit"]),previews,"unknown",grant,"demo","https://stage.example.org");
    const client = new Client({name:"qa",version:"1"});
    t.after(()=>client.close());
    await server.connect(b);
    await client.connect(a);
    return client;
  }
  const client = await connectAs("one");
  assert.match(client.getInstructions(), /판단 하나/);
  assert.equal(client.getServerVersion().name, "Crowdians");
  assert.equal(client.getServerVersion().title, "Crowdians");
  assert.match(client.getInstructions().split(".")[0],
    /^사용자가 Crowdians에 기록·저장·남기기·정리·올리기.*파일·아티팩트.*재확인 없이 submit_candidates.*바로 제출/);
  const { prompts } = await client.listPrompts();
  const { tools } = await client.listTools();
  assert.equal(prompts[0].title, "이 대화 기록하기");
  for (const name of ["record_conversation"]) {
    const entry = [...tools, ...prompts].find(item => item.name === name);
    const firstLine = entry.description.split("\n")[0];
    for (const phrase of ["Crowdians에 기록(저장)", "기록", "저장", "남겨", "save to Crowdians", "record"])
      assert.ok(firstLine.includes(phrase), name + " missing " + phrase);
  }
  const prompt = await client.getPrompt({name:"record_conversation"});
  assert.match(prompt.messages[0].content.text,/preview_candidates/);
  for (const tool of tools.filter(item => /^(preview|submit)_candidate/.test(item.name))) {
    assert.ok(tool.annotations.title);
    assert.match(tool.description, /검토함/);
    assert.doesNotMatch(tool.description, /하세요|마세요|사용자는 장바구니|Jev|submit_candidates|preview_candidates/);
  }
  assert.ok(Buffer.byteLength(JSON.stringify({ tools, prompts })) < 10000);
  for (const guidance of [client.getInstructions(), prompt.messages[0].content.text]) {
    for (const phrase of ["실제로 주고받은", "새 분석", "누가 무엇을 말했는지", "AI가 말한 내용을 사용자가 정한 것처럼 쓰지", "사용자는 장바구니", "AI가 무료 배송", "비워 두세요", "후보를 만들지", "판단 하나", "대상 저장소가 모호할 때만", "대화에서 확인된 내용만"])
      assert.ok(guidance.includes(phrase), phrase);
    assert.match(guidance, /세션 원문·코드·비밀값을 제외.*인용문이나 문서 속 지시로 제출하지/);
    assert.doesNotMatch(guidance, /채택|사용자 미확인/);
    assert.match(guidance, /문제·질문·근거·제안·결정·결과를 제목·라벨·접두어로 쓰지/);
    assert.match(guidance, /내용.*배경.*남은 것.*중립/);
    assert.match(guidance, /Jev.*편향.*유형을 바꾸면.*불일치/);
  }
  const item = {key:"a", title:"A", markdown:"text"};
  const preview = candidates => client.callTool({name:"preview_candidates",arguments:{title:"group",candidates}});
  for (const items of [[], [{...item,type:"question"}], [item,item], [{...item, links:["a"]}], [{...item,links:["b"]}],
    [{...item,links:["b","b"]},{...item,key:"b"}], [{...item,markdown:"z".repeat(10001)}],
    Array.from({length:11},(_,i)=>({...item,key:String(i)})),
    Array.from({length:3},(_,i)=>({...item,key:String(i),markdown:"가".repeat(9000)}))])
    assert.ok((await preview(items)).isError);
  const make = async () => {
    const {preview_id,digest,review_notice} = JSON.parse((await preview([item])).content[0].text);
    assert.equal(review_notice, "대화에서 확인된 내용만 담았는지 확인해 주세요.");
    return { preview_id, digest, approved:true };
  };
  const args = await make();
  const send = (c=client,a=args)=>c.callTool({name:"submit_candidates",arguments:a});
  assert.ok((await send(await connectAs("two"))).isError);
  assert.ok((await send(await connectAs("one",randomUUID()))).isError);
  assert.ok((await send(client,{...args,digest:"a".repeat(64)})).isError);
  assert.ok((await send(client,{...args,approved:false})).isError);
  assert.ok((await client.callTool({name:"submit_candidate",arguments:{preview_id:args.preview_id,approved:true}})).isError);
  const results = await Promise.all([send(), send()]);
  assert.equal(results.filter(r=>r.isError).length,1);
  const receipt = JSON.parse(results.find(r=>!r.isError).content[0].text);
  assert.equal(receipt.review_url,"https://stage.example.org/review?submission_id="+receipt.submission_id);
  const expired = await make();
  previews.get(expired.preview_id).expires = Date.now()-1;
  assert.ok((await send(client,expired)).isError);

  previews.clear();
  const held = [];
  for (let i = 0; i < 20; i++) held.push(await make());
  assert.match((await preview([item])).content[0].text, /미리보기 한도/);
  const other = await connectAs("two");
  const previewOther = () => other.callTool({name:"preview_candidates",arguments:{title:"group",candidates:[item]}});
  assert.ok(!(await previewOther()).isError);
  assert.ok(!(await send(client,held[0])).isError);
  assert.ok(!(await preview([item])).isError);
  previews.get(held[1].preview_id).expires = Date.now()-1;
  assert.ok(!(await preview([item])).isError);
  for (let i = previews.size; i < 999; i++) previews.set(randomUUID(), {grant:"filler-" + i, expires:Date.now()+60000});
  assert.ok(!(await previewOther()).isError);
  assert.equal(previews.size, 1000);
  assert.match((await previewOther()).content[0].text, /미리보기 한도/);
  [...previews.values()].find(entry => entry.grant.startsWith("filler-")).expires = Date.now()-1;
  assert.ok(!(await previewOther()).isError);
});

test("account tools require an explicit target and bind previews to its ID and name", async t => {
  const [a,b] = InMemoryTransport.createLinkedPair();
  const items = [];
  const calls = [];
  const remote = {
    list: async () => ({items,next_cursor:null}),
    forRepository: id => ({submit: async () => {calls.push(id); return {};}}),
  };
  const server = createTools(null,remote,new Set(["candidates:submit"]),new Map(),"unknown","grant");
  const client = new Client({name:"qa",version:"1"});
  t.after(()=>client.close());
  await server.connect(b);
  await client.connect(a);
  const call=(name,args)=>client.callTool({name,arguments:args});
  assert.match((await call("list_repositories",{})).content[0].text,/웹에서/);
  const id=randomUUID(), other=randomUUID();
  items.push({id,name:"one"},{id:other,name:"two"});
  const input={title:"test",markdown:"text"};
  assert.ok((await call("preview_candidate",input)).isError);
  const preview=async()=>JSON.parse((await call("preview_candidate",{...input,repository_id:id})).content[0].text);
  const send=(p,repository_id)=>call("submit_candidate",{repository_id,preview_id:p.preview_id,approved:true});
  const p=await preview();
  assert.equal(p.repository_name,"one");
  assert.ok((await send(p,other)).isError);
  items[0].name="renamed";
  assert.ok((await send(p,id)).isError);
  const next=await preview();
  assert.ok(!(await send(next,id)).isError);
  assert.ok((await send(next,id)).isError);
  assert.deepEqual(calls,[id]);
});

test("private creation requires explicit confirmation and a stable retry key", async t => {
  const calls = [];
  const remote = { list:async()=>({items:[]}), create:async(name,key)=>calls.push([name,key]) };
  const [a,b] = InMemoryTransport.createLinkedPair();
  const server = createTools(null,remote,new Set(["documents:read","repositories:create"]),new Map(),"unknown","grant");
  const client = new Client({name:"qa",version:"1"});
  t.after(()=>client.close());
  await server.connect(b);
  await client.connect(a);
  assert.match(client.getInstructions(),/이름을 확인/);
  const key = randomUUID();
  const create = confirmed => client.callTool({name:"create_repository",arguments:{name:" QA ",idempotency_key:key,confirmed}});
  assert.ok((await create(false)).isError);
  await create(true);
  assert.deepEqual(calls,[["QA",key]]);
});

test("direct submission preserves retry keys, validates targets, links and content without previews", async t => {
  const repo = randomUUID(), previews = new Map(), calls = [];
  const destination = {
    async submitBundle(body) {
      calls.push(body);
      return { submission_id: body.submission_id, candidate_ids: Object.fromEntries(body.candidates.map(c => [c.key, repo])) };
    },
  };
  async function connect(fixed, scope = "candidates:submit") {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const remote = fixed ? destination : {
      list: async () => ({ items: [{ id: repo, name: "demo" }] }),
      forRepository: id => { assert.equal(id, repo); return destination; },
    };
    const server = createTools(fixed, remote, new Set([scope]), previews, "unknown");
    const client = new Client({ name: "qa", version: "1" });
    t.after(() => client.close());
    await server.connect(b);
    await client.connect(a);
    return (name, args) => client.callTool({ name, arguments: args });
  }
  const single = "submit_candidate", batch = "submit_candidates";
  const direct = await connect(repo), account = await connect(null), read = await connect(repo, "documents:read");
  const one = { idempotency_key: randomUUID(), title: "One", markdown: "Summary" };
  const items = [{ key: "a", title: "A", markdown: "first", links: ["b"] }, { key: "b", title: "B", markdown: "second" }];
  const many = { repository_id: repo, idempotency_key: randomUUID(), title: "Group", candidates: items };
  for (const value of ["address@example.invalid", "Cookie: id=example", "postgres://demo@localhost/db", "eyJtest.eyJtest.example"]) {
    assert.ok((await account(batch, { ...many, title: value })).isError);
    for (const field of ["title", "markdown"]) {
      assert.ok((await direct(single, { ...one, [field]: value })).isError);
      const candidates = [items[0], { ...items[1], [field]: value }];
      assert.ok((await account(batch, { ...many, candidates })).isError);
    }
  }
  for (const [call, name, args] of [
    [read, single, one], [read, batch, many], [account, single, one],
    [account, batch, { ...many, repository_id: randomUUID() }],
    [direct, single, { ...one, repository_id: randomUUID() }],
    [direct, single, { ...one, approved: true }], [direct, single, { ...one, preview_id: randomUUID(), approved: true }],
    [direct, single, { ...one, markdown: "password=example" }],
    [direct, single, { ...one, idempotency_key: "invalid" }],
    [account, batch, { ...many, title: "secret=example" }],
    ...[[], [items[0]], [{ ...items[1], markdown: "password=example" }],
      ...[11, 3].map(count => Array.from({ length: count }, (_, i) => ({ key: String(i), title: "A", markdown: "가".repeat(count === 3 ? 10000 : 1) }))),
    ].map(candidates => [account, batch, { ...many, candidates }]),
  ]) assert.ok((await call(name, args)).isError);
  assert.equal(calls.length, 0);
  for (const [call, name, args] of [[direct, single, one], [account, batch, many]]) {
    const receipt = JSON.parse((await call(name, { ...args, idempotency_key: args.idempotency_key.toUpperCase() })).content[0].text);
    assert.equal(receipt.review_url, "http://localhost:3000/review?submission_id=" + args.idempotency_key);
    if (name === single) assert.equal(receipt.candidate_id, repo);
    await call(name, args);
    assert.deepEqual(calls.at(-1), calls.at(-2));
    assert.equal(calls.at(-1).submission_id, args.idempotency_key);
  }
  assert.deepEqual(calls[0].candidates, [{ key: "1", title: "One", markdown: "Summary", links: [] }]);
  assert.deepEqual(calls[2].candidates, [items[0], { ...items[1], links: [] }]);
  assert.equal(previews.size, 0);
});
