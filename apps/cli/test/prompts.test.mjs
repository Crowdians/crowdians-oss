import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { confirm, selectMany, selectOne } from "../prompts.mjs";
import { promptAgents } from "../agents.mjs";
import { terminal } from "./terminal.mjs";

function rawTerminal() {
  const io = terminal();
  const modes = [];
  io.input.setRawMode = value => modes.push(value);
  const listeners = process.listenerCount("SIGINT");
  function restored() {
    assert.deepEqual(modes, [true, false]);
    assert.match(io.text(), /\x1b\[\?25l[\s\S]*\x1b\[\?25h/);
    for (const name of ["data", "error", "end", "close", "keypress"])
      assert.equal(io.input.listenerCount(name), 0, name);
    assert.equal(process.listenerCount("SIGINT"), listeners);
  }
  async function press(keys) {
    await sleep(75);
    io.input.write(keys);
  }
  return { ...io, press, restored };
}

test("a buffered Enter cannot confirm the next prompt before a real selection", async () => {
  const io = rawTerminal();
  io.input.write("\r");
  const answer = selectOne("Choose", ["One", "Two"], io);
  await io.press("j\r");
  assert.equal(await answer, 1);
  io.restored();
});

test("selectOne accepts arrows and j/k, wraps, and cleans up", async () => {
  for (const keys of ["\x1b[B\r", "j\r", "k\x1b[A\r"]) {
    const io = rawTerminal();
    const answer = selectOne("Choose", ["One", "Two", "Three"], io);
    await io.press(keys);
    assert.equal(await answer, 1);
    assert.match(io.text(), /↑↓ move · Enter select/);
    assert.match(io.text(), /❯ Two/);
    io.restored();
  }
});

test("selectMany toggles with Space and retains configured agent state", async () => {
  const io = rawTerminal();
  const answer = promptAgents({ claude: "enabled" }, io);
  assert.match(io.text(), /Claude Code.*Quiet.*across all your projects.*unless you removed it with CLI 0\.1\.3 or later/);
  assert.match(io.text(), /Select agents for automatic recording \(↑↓ move · Space toggle · Enter confirm\)/);
  assert.match(io.text(), /❯ \[x\] Claude Code/);
  await io.press(" \x1b[A \r");
  assert.deepEqual(await answer, [["claude", false], ["codex", false], ["antigravity", true]]);
  assert.match(io.text(), /❯ \[x\] Antigravity/);
  io.restored();
});

test("confirm supports a default and explicit answers", async () => {
  for (const [keys, defaultYes, expected] of [["\r", true, true], ["\r", false, false], ["y", false, true], ["n", true, false]]) {
    const io = rawTerminal();
    const answer = confirm("Continue?", defaultYes, io);
    await io.press(keys);
    assert.equal(await answer, expected);
    io.restored();
  }
});

test("Esc, Ctrl+C, EOF and stream errors restore the terminal", async () => {
  for (const stop of [
    input => input.write("\x1b"), input => input.write("\x03"),
    input => input.end(), input => input.emit("error", new Error("stream error")),
  ]) {
    const io = rawTerminal();
    const answer = selectMany("Choose", ["One"], [], io);
    stop(io.input);
    await assert.rejects(answer, /canceled|stream error/);
    io.restored();
  }
});

test("numeric fallback validates choices and non-TTY streams never prompt", async () => {
  const io = terminal("0", "2");
  assert.equal(await selectOne("Choose", ["One", "Two"], io), 1);
  assert.match(io.text(), /Choose a number: .*Enter a number from the list/);
  assert.doesNotMatch(io.text(), /\x1b/);
  const multi = terminal("1,2", "");
  assert.deepEqual(await selectMany("Choose", ["One", "Two"], [0], multi), new Set([1]));
  assert.match(multi.text(), /Numbers to toggle .*Enter to confirm/);
  assert.equal(await confirm("Continue?", true, terminal("no")), false);
  const pipe = terminal();
  pipe.input.isTTY = false;
  await assert.rejects(selectOne("Choose", ["One"], pipe), /interactive terminal/);
  await assert.rejects(selectMany("Choose", ["One"], [], pipe), /interactive terminal/);
  await assert.rejects(confirm("Continue?", true, pipe), /interactive terminal/);
  assert.equal(pipe.text(), "");
});

test("a trailing key in the same chunk cannot change an accepted selection", async () => {
  const io = rawTerminal();
  const result = selectMany("Choose", ["One", "Two"], [], io);
  await io.press(" \r ");
  assert.deepEqual(await result, new Set([0]));
  io.restored();
});

test("numeric fallback releases the reader when a stream fails", async () => {
  for (const stream of ["input", "output"]) {
    const io = terminal();
    const result = selectOne("Choose", ["One"], io);
    io[stream].emit("error", new Error("stream error"));
    await assert.rejects(result, /canceled/);
    assert.equal(io.input.listenerCount("data"), 0);
    assert.equal(io.output.listenerCount("error"), 0);
  }
});
