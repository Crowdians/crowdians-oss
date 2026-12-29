import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

async function setup(t) {
  const home = mkdtempSync(join(tmpdir(), "crowdians-credentials-"));
  const env = process.env.CROWDIANS_HOME;
  const store = process.env.CROWDIANS_CREDENTIAL_STORE;
  process.env.CROWDIANS_HOME = home;
  delete process.env.CROWDIANS_CREDENTIAL_STORE;
  t.after(() => {
    if (env === undefined) delete process.env.CROWDIANS_HOME;
    else process.env.CROWDIANS_HOME = env;
    if (store !== undefined) process.env.CROWDIANS_CREDENTIAL_STORE = store;
    rmSync(home, { recursive: true, force: true });
  });
  const { locked } = await import("../credentials.mjs?" + randomUUID());
  return { file: join(home, "credentials"), locked };
}

test("reject a symlink in the credential index", async t => {
  const {file, locked} = await setup(t);
  writeFileSync(file + ".target", "{}", {mode: 0o600});
  symlinkSync(file + ".target", file);
  await assert.rejects(locked("local", randomUUID(), () => {}), /0600/);
});

test("keychain denial never downgrades to file storage",
  {skip: process.platform !== "darwin"}, async t => {
    const {file, locked} = await setup(t);
    const id = randomUUID();
    const grant = {repository_id:id, grant_id:randomUUID(), access_token:randomUUID(),
      refresh_token:randomUUID(), expires_in:900, refresh_expires_at:new Date().toISOString()};
    let denied = true, saved;
    const stub = t.mock.method(childProcess, "spawnSync", (_exe,args,options) => {
      if (denied) return {status:1};
      if (args[0] === "-i") saved = options.input.trim().split(" ").at(-1);
      return {status:0,stdout:saved};
    });
    syncBuiltinESMExports();
    t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
    const store = () => locked("local",id,(_,save) => save(grant));
    await assert.rejects(store(), /OS/);
    assert.equal(existsSync(file),false);
    denied = false;
    assert.equal(await store(), "mac");
    assert.ok(!readFileSync(file,"utf8").includes(grant.access_token));
    await locked("local",id, row => assert.ok(row.refresh_token === grant.refresh_token));
  });

test("reject a credential store sharing the project state directory", async t => {
  const { file, locked } = await setup(t);
  writeFileSync(join(file, "..", "state.json"), "{}");
  await assert.rejects(locked("local", null, async () => {}), /CROWDIANS_HOME/);
  assert.equal(existsSync(file), false);
});
