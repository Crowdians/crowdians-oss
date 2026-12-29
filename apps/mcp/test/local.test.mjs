import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const cli = fileURLToPath(new URL("../../cli/cli.mjs", import.meta.url));
const setup = fileURLToPath(new URL("../setup.mjs", import.meta.url));

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "crowdians-local-"));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const cwd = join(home, "test project");
  mkdirSync(cwd);
  const bin = join(home, "bin");
  mkdirSync(bin);
  const env = { HOME: home, PATH: [bin, "/usr/bin", "/bin"].join(delimiter) };
  const run = (...args) => execFileSync(process.execPath, args, { env, cwd, encoding: "utf8" });
  return { cwd, env, bin, run, config: () => JSON.parse(run(setup)).mcpServers.crowdians };
}

test("only a fresh project without the CLI selects the remote endpoint", t => {
  const { cwd, env, bin, run, config } = fixture(t);
  assert.deepEqual(config(), { url: "https://mcp.crowdians.com/mcp" });
  const stopped = () => {
    const result = spawnSync(process.execPath, [setup], { cwd, env });
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout.length, 0);
  };
  const launcher = join(bin, "crowdians");
  symlinkSync(cli, launcher);
  stopped();
  run(cli, "init", "--no-agent");
  assert.equal(config().command, process.execPath);
  rmSync(launcher);
  stopped();
  symlinkSync(join(bin, "missing"), launcher);
  stopped();
});

test("stdio saves only to the bound CLI project and never uploads on failure", async t => {
  const { cwd, env, bin, run, config } = fixture(t);
  symlinkSync(cli, join(bin, "crowdians"));
  run(cli, "init", "--no-agent");
  let requests = 0;
  const api = createServer((req, res) => { requests++; res.writeHead(500).end(); });
  await new Promise(resolve => api.listen(0, "127.0.0.1", resolve));
  t.after(() => api.close());
  env.CROWDIANS_API_URL = "http://127.0.0.1:" + api.address().port + "/api/v1";
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ ...config(), cwd: bin, env }));
  t.after(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["record_conversation"]);
  const record = args => client.callTool({ name: "record_conversation", arguments: args });
  const first = { title: "--quiet", markdown: "Meet on Saturday." };
  const second = { title: "Venue", markdown: "Use the library." };
  for (const args of [{ candidates: [first, { ...second, markdown: "test@example.org" }] },
    { candidates: [first], repository_id: "other" }, { candidates: [] }])
    assert.equal((await record(args)).isError, true);
  assert.deepEqual(JSON.parse(run(cli, "list", "--unsent", "--json")), []);
  for (let i = 0; i < 2; i++) {
    const reply = await record({ candidates: [first, second] });
    assert.deepEqual(JSON.parse(reply.content[0].text), { destination: "local", count: 2 });
  }
  const vault = join(cwd, ".crowdians");
  const drafts = join(vault, "drafts");
  assert.deepEqual(readdirSync(drafts).map(name => readFileSync(join(drafts, name), "utf8")).sort(),
    [first.markdown, second.markdown]);
  assert.equal(JSON.parse(run(cli, "list", "--unsent", "--json")).length, 2);
  renameSync(vault, join(cwd, "moved"));
  assert.equal((await record({ candidates: [first] })).isError, true);
  assert.equal(requests, 0);
});
