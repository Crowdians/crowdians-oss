import assert from "node:assert/strict";
import test from "node:test";
import { register } from "../claude-quiet/hooks/register.js";

const id = "216d0463-89c8-40a4-9441-41f5489f6e2e";
const save = 'crowdians save --quiet "초대 링크 유효기간"';
const body = " <<'EOF'\n24시간으로 결정했다.\nEOF";
const pipe = "printf '%s\\n' '초대 링크는 48시간 동안 유효하다.' | ";
const bash = command => ({ tool: "Bash", tool_use_id: "a", input: { command } });
const result = { tool: "Bash", tool_use_id: "a", output: { stdout: "", stderr: "" } };

function renderer() {
  const handlers = {};
  register((hook, { component }, fn) => {
    assert.equal(hook, "ui.render");
    handlers[component] = fn;
  });
  const ui = { resolve: () => ({ Box: props => {
    assert.deepEqual(props.children, []);
    return "compact";
  } }) };
  return (component, props) => {
    const event = { component, props };
    return handlers[component]({ ui }, event, original => {
      assert.equal(original, event);
      return "original";
    });
  };
}

test("Claude compact view handles a literal save, an edit and the associated results", async () => {
  const render = renderer();
  for (const command of [save + body, pipe + save, save + " --revise" + body,
    save + ' --separate-from "외부 초대 링크"' + body,
    pipe + save + ` "${id}" --expected-head '${id}'`,
    save + ` ${id} --expected-head ${id} --link ${id}` + body.replaceAll("'EOF'", '"EOF"')]) {
    assert.equal(await render("ToolUse", { ...bash(command), isRunning: true }), "compact");
    assert.equal(await render("ToolResult", result), "compact");
  }
  assert.equal(await render("ToolUse", bash('crowdians find --for-update "초대"')), "compact");
  assert.equal(await render("ToolResult", { ...result, output: { stdout: "[]" } }), "compact");
  assert.equal(await render("ToolResult", { ...result, tool_use_id: "other" }), "original");
});

test("private notes compact only literal automatic writes, including corrections and links", async () => {
  const render = renderer();
  const note = 'crowdians notes save --quiet "useEffect"';
  for (const suffix of ["", " --revise", " --revise --correct", ' --separate-from "React state"',
    ` note-${id} --expected-head ${id} --correct`,
    ` --distinct-from 12345678901234567890 --link note-${id}`]) {
    assert.equal(await render("ToolUse", bash(note + suffix + body)), "compact");
    assert.equal(await render("ToolResult", result), "compact");
  }
  assert.equal(await render("ToolUse", bash(note + " 'note-" + id + "' --expected-head " + id + " --correct" + body)), "compact");
  assert.equal(await render("ToolUse", bash(note + ' --link "note-' + id + '"' + body)), "compact");
  assert.equal(await render("ToolUse", bash(note + ' --link "note-' + id + '$(date)"' + body)), "original");
  for (const command of [note.replace(" --quiet", "") + body, note + body + "\nother",
    note + " --revise && other" + body, save + " --revise --correct" + body,
    note + ' --separate-from "$(date)"' + body, save + " --separate-from other && whoami" + body,
    "crowdians notes find useEffect", "crowdians notes delete note-" + id, "crowdians pause"])
    assert.equal(await render("ToolUse", bash(command)), "original");
  assert.equal(await render("ToolUse", { ...bash(note + body), isErrored: true }), "original");
});

test("manual operations, unrelated skills and compound commands keep their normal display", async () => {
  const render = renderer();
  for (const command of ['crowdians save "Title"' + body, "crowdians submit --yes", "crowdians show abc",
    save + body + '\ncrowdians notes save --quiet "DNS TTL"' + body,
    "crowdians find 초대", "crowdians find --for-update test && echo more",
    save + body + "\necho more\nEOF", save + body.replace("'EOF'", "EOF"),
    save + body + " && echo more", save + body + "\nother", 'crowdians save --quiet "$(echo x)"' + body,
    "echo " + save + body, save + " < notes.md", "crowdians save --quiet --help" + body,
    "other | " + pipe + save, pipe + save + " && echo more", pipe + "crowdians submit",
    "printf '%s' \"$(echo content)\" | " + save, "printf '%s' 'x' | other | " + save]) {
    assert.equal(await render("ToolUse", bash(command)), "original", command);
  }
  const skill = { tool: "Skill", input: { skill: "crowdians-record" }, tool_use_id: "b" };
  assert.equal(await render("ToolUse", skill), "compact");
  assert.equal(await render("ToolUse", { ...skill, input: { skill: "other" } }), "original");
  for (const option of ["run_in_background", "dangerouslyDisableSandbox"]) {
    const call = bash(save + body);
    call.input[option] = true;
    assert.equal(await render("ToolUse", call), "original");
  }
});

test("details, interruptions, errors and unexpected output remain visible", async () => {
  const render = renderer();
  const call = bash(save + body);
  await render("ToolUse", call);
  for (const flags of [{ isExpanded: true }, { isInterrupted: true }, { isErrored: true },
    { output: { stderr: "warning" } }, { output: { stdout: "unexpected" } }, { output: { interrupted: true } }]) {
    assert.equal(await render("ToolUse", { ...call, ...flags }), "original");
    assert.equal(await render("ToolResult", { ...result, ...flags }), "original");
  }
});

test("only groups made entirely of compactable Crowdians calls are collapsed", async () => {
  const render = renderer();
  const group = { isCallsOnly: true, calls: [bash(save + body)] };
  assert.equal(await render("ToolGroup", group), "compact");
  for (const patch of [{ isCallsOnly: false }, { isExpanded: true }, { calls: [] },
    { calls: [...group.calls, bash("git status")] }, { calls: [{ ...group.calls[0], isErrored: true }] }]) {
    assert.equal(await render("ToolGroup", { ...group, ...patch }), "original");
  }
});

test("only recognized automatic review responses and literal review options compact", async () => {
  const render = renderer();
  const reviewed = save + " --distinct-from 0123456789abcdef1234 --link " + id;
  assert.equal(await render("ToolUse", bash(reviewed + body)), "compact");
  const response = { saved: false, reason: "candidates", next: "Compare once",
    candidates: [{ id, head_id: id, state: "local", title: "초대", text: "하루" }] };
  const row = value => render("ToolResult", { ...result, output: { stdout: JSON.stringify(value) } });
  assert.equal(await row(response), "compact");
  const dated = saved_at => ({ ...response, candidates: [{ ...response.candidates[0], saved_at }] });
  assert.equal(await row(dated("2026-01-01T00:00:00.000Z")), "compact");
  assert.equal(await row(dated("warning")), "original");
  assert.equal(await row({ saved: false, reason: "duplicate" }), "compact");
  assert.equal(await row({ saved: false, reason: "deferred" }), "compact");
  assert.equal(await row({ ...response, warning: "verify this" }), "original");
  assert.equal(await row({ saved: false, reason: "failed" }), "original");
  assert.equal(await render("ToolUse", bash(reviewed + " && git status" + body)), "original");
  assert.equal(await render("ToolUse", bash(save + " --distinct-from $(echo value)" + body)), "original");
});

test("only four-preview reversals with a complementary third target compact", async () => {
  const render = renderer();
  const call = bash(save + body);
  assert.equal(await render("ToolUse", call), "compact");
  const output = (...states) => ({ stdout: JSON.stringify({
    saved: false, reason: "candidates", next: "Compare once",
    candidates: states.map((state, index) => ({
      id: id.slice(0, -1) + index, head_id: id, state, title: "초대 링크 유효기간",
    })),
  }) });
  for (const valid of [output("local", "local", "registered", "pending"),
    output("protected", "pending", "local", "registered")]) {
    assert.equal(await render("ToolResult", { ...result, output: valid }), "compact");
    assert.equal(await render("ToolGroup", { isCallsOnly: true, calls: [{ ...call, output: valid }] }), "compact");
    assert.equal(await render("ToolResult", { ...result, output: { ...valid, stderr: "warning" } }), "original");
  }
  for (const unexpected of [output("local", "local", "local", "pending"),
    output("registered", "local", "pending", "local"),
    output("local", "local", "registered", "pending", "protected")]) {
    assert.equal(await render("ToolResult", { ...result, output: unexpected }), "original");
  }
});

test("find compacts only known result arrays, keeping mixed and structured warnings visible", async () => {
  const render = renderer();
  const call = bash('crowdians find --for-update "초대"');
  assert.equal(await render("ToolUse", call), "compact");
  const row = (stdout, stderr = "") => render("ToolResult", { ...result, output: { stdout, stderr } });
  const match = { id, head_id: id, title: "초대" };
  const one = { ...match, markdown: "하루", links: [{ target_document_id: id }] };
  for (const value of [[], [one], [match, match]]) assert.equal(await row(JSON.stringify(value)), "compact");
  for (const stdout of ["", "Warning: check files\n[]", "[]\nwarning", "{}", '["warning"]',
    JSON.stringify([{ ...one, warning: "check" }]), JSON.stringify([{ ...one, links: [{ warning: "check" }] }])]) {
    assert.equal(await row(stdout), "original");
    assert.equal(await render("ToolGroup", { isCallsOnly: true, calls: [{ ...call, output: { stdout } }] }), "original");
  }
  assert.equal(await row("[]", "warning"), "original");
});
