import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalAddress, openBrowser, waiting } from "../browser.mjs";

const base = "http://localhost:3000/cli/authorize";
const manual = base + "#device";
const user_code = "ABCD-2345";
const complete = base + "#user_code=" + user_code;
const device = { verification_uri: base, verification_uri_complete: complete, user_code };

test("device approval always opens the code entry page, including with a complete link in the response", () => {
  assert.equal(approvalAddress(device), manual);
  assert.equal(approvalAddress({ verification_uri: base, user_code }), manual);
  for (const url of [base + "?user_code=" + user_code, complete + "A", complete.replace("localhost", "other")])
    assert.throws(() => approvalAddress({...device, verification_uri_complete: url}));
  for (const verification_uri of ["file:///tmp", complete, base + "?user_code=" + user_code])
    assert.throws(() => approvalAddress({ verification_uri, user_code }));
  assert.throws(() => approvalAddress({ verification_uri: base, user_code: "invalid" }));
});

test("desktop launchers open the code-free address and suppress child output", () => {
  for (const [platform, program] of [["darwin", "/usr/bin/open"], ["linux", "xdg-open"], ["win32", "cmd.exe"]]) {
    let launched;
    const run = (file, args, options) => {
      launched = { file, args, options };
      return {status: 0};
    };
    assert.equal(openBrowser(approvalAddress(device), { platform, env: {}, run }), true);
    assert.equal(launched.file, program);
    assert.equal(launched.options.stdio, "ignore");
    if (platform === "win32") {
      assert.equal(launched.options.env.CROWDIANS_APPROVAL_URL, manual);
      assert.match(launched.args.at(-1), /^start /);
      assert.ok(!launched.args.join(" ").includes(user_code));
    } else assert.deepEqual(launched.args, [manual]);
  }
});

test("no-browser, SSH, CI and failed launch use manual entry", () => {
  let count = 0;
  const run = () => { count++; return {status: 1}; };
  for (const env of [{SSH_CONNECTION:"local"}, {SSH_TTY:"tty"}, {SSH_CLIENT:"client"}, {CI:"true"}])
    assert.equal(openBrowser(base, {platform:"linux", env, run}), false);
  assert.equal(openBrowser(base, {noBrowser:true, env:{}, run}), false);
  assert.equal(count, 0);
  assert.equal(openBrowser(base, {platform:"linux", env:{}, run}), false);
  assert.equal(count, 1);
  assert.equal(openBrowser(base, {platform:"linux", env:{}, run: () => { throw Error(); }}), false);
});

test("spinner clears on completion and non-interactive output stays plain", () => {
  for (const isTTY of [true, false]) {
    let text = "";
    const stop = waiting({isTTY, write: line => text += line});
    stop();
    assert.match(text, /Waiting for approval/);
    assert.equal(text.includes("\x1b"), isTTY);
  }
});
