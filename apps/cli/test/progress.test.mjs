import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { markRecorded, recordingContext, shouldReview } from "../progress.mjs";

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "crowdians-context-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, ".gitignore"), "*\n");
  return { dir, worktree: "private-worktree" };
}

test("session instructions refresh on start, compaction, scope changes and expiry without storing private text", t => {
  const sessionContext = scratch(t);
  for (const agent of ["claude", "codex"]) {
    const get = (event, extra = {}, extended = false) => recordingContext(agent, {
      hook_event_name: event, session_id: "secret-id", prompt: "secret-prompt", ...extra,
    }, { sessionContext, extended })?.hookSpecificOutput;
    const prompt = (extra, extended) => get("UserPromptSubmit", extra, extended)?.additionalContext;
    assert.match(prompt(), /crowdians save/);
    for (const source of ["startup", "resume", "compact"]) {
      const start = get("SessionStart", { source });
      assert.equal(start.hookEventName, "SessionStart");
      assert.match(start.additionalContext, /No activation means no automatic recording/);
      assert.match(start.additionalContext, /--revise/);
      assert.match(start.additionalContext, /--separate-from/);
      assert.match(start.additionalContext, /Skip reconfirmation/);
      assert.doesNotMatch(start.additionalContext, /crowdians notes/);
      assert.ok(prompt().length < 120);
    }
    assert.equal(get("SessionStart", { agent_id: "child" }), undefined);
    assert.match(prompt({ session_id: "other" }), /crowdians save/);
    assert.match(prompt({ session_id: "" }), /crowdians save/);
    const extended = prompt({}, true);
    assert.match(extended, /crowdians notes save.*independent learning topic.*one-off/);
    assert.match(extended, /Skip routine follow-ups.*key exception.*corrections/);
    assert.match(extended, /--revise.*--correct/);
    assert.match(extended, /opt-outs.*crowdians pause.*crowdians resume/);
    assert.match(extended, /For saves: no skill, pre-search or extra AI/);
    assert.match(prompt({}, true), /^Crowdians extended active/);
    assert.doesNotMatch(prompt(), /crowdians notes/);
    const paths = readdirSync(sessionContext.dir).filter(n => n.startsWith("record-context-"));
    for (const name of paths) {
      const path = join(sessionContext.dir, name);
      const data = readFileSync(path, "utf8");
      assert.doesNotMatch(name + data, /secret-id|secret-prompt|private-worktree|crowdians save/);
      writeFileSync(path, JSON.stringify({ ...JSON.parse(data), expires: 1 }));
    }
    assert.match(prompt(), /crowdians save/);
    assert.ok(prompt().length < 120);
  }
});

test("session instructions fail back to the standalone hook for missing, unsafe or damaged state", t => {
  const sessionContext = scratch(t);
  const emit = hook_event_name => recordingContext("codex", { hook_event_name, session_id: "s" },
    { sessionContext })?.hookSpecificOutput.additionalContext;
  emit("SessionStart");
  const file = join(sessionContext.dir, readdirSync(sessionContext.dir).find(n => n.startsWith("record-context-")));
  const target = join(sessionContext.dir, "unrelated");
  writeFileSync(file, "{");
  assert.match(emit("UserPromptSubmit"), /crowdians save/);
  rmSync(file);
  writeFileSync(target, "original");
  symlinkSync(target, file);
  assert.equal(emit("SessionStart"), undefined);
  assert.match(emit("UserPromptSubmit"), /crowdians save/);
  assert.equal(readFileSync(target, "utf8"), "original");
  rmSync(file);
  rmSync(join(sessionContext.dir, ".gitignore"));
  assert.equal(emit("SessionStart"), undefined);
  assert.match(emit("UserPromptSubmit"), /crowdians save/);
});

test("session instructions for Antigravity skip continuations and refresh on rollback or after eight prompts", t => {
  const sessionContext = scratch(t);
  const emit = (initialNumSteps, extra = {}) => recordingContext("antigravity", {
    hookEventName: "PreInvocation", invocationNum: 0, conversationId: "main", initialNumSteps, ...extra,
  }, { sessionContext })?.injectSteps[0].systemMessage.systemMessage;
  assert.match(emit(0, { hookEventName: "SessionStart" }), /--revise/);
  assert.equal(emit(1, { invocationNum: 1 }), undefined);
  assert.equal(emit(1, { rootConversationId: "parent" }), undefined);
  assert.equal(emit(1, { continuationActive: true }), undefined);
  assert.match(emit(undefined), /crowdians save/);
  for (let i = 1; i <= 8; i++) assert.ok(emit(i).length < 120);
  assert.match(emit(9), /--revise/);
  assert.match(emit(3), /--revise/);
  assert.ok(emit(4).length < 120);
});

test("separate tool calls and quoted stdin apply at startup, on fallback and without session context", t => {
  const sessionContext = scratch(t);
  for (const agent of ["claude", "codex", "antigravity"]) {
    const get = (event, context, session = "session") => {
      const hook = recordingContext(agent, {
        hook_event_name: event, session_id: session, conversationId: session, initialNumSteps: 1,
        hookEventName: event === "SessionStart" ? event : "PreInvocation", invocationNum: 0,
      }, { extended: true, sessionContext: context });
      return hook.hookSpecificOutput?.additionalContext ?? hook.injectSteps[0].systemMessage.systemMessage;
    };
    const startup = get("SessionStart", sessionContext);
    const fallback = get("UserPromptSubmit", sessionContext, "other-session");
    const standalone = get("UserPromptSubmit");
    assert.equal(fallback, standalone);
    for (const instructions of [startup, standalone]) {
      assert.match(instructions, /Separate tool call per save\. Quoted heredoc, no pipe/);
      assert.doesNotMatch(instructions, /Pick one|title alone|\| *crowdians|CROWDIANS_AGENT/);
    }
    assert.match(startup, /Never mention saves unless asked/);
    assert.match(standalone, /Only if asked: mention saves,/);
    assert.match(startup, /Body only on stdin.*never an argument/);
    assert.match(startup, /insert options before <</);
    assert.doesNotMatch(get("UserPromptSubmit", sessionContext), /<<|crowdians notes/);
  }
});

test("both scopes show the draft body and distinguish ongoing opt-outs from resuming", t => {
  const sessionContext = scratch(t);
  for (const extended of [false, true]) {
    for (const [hook_event_name, context] of [["UserPromptSubmit"], ["SessionStart", sessionContext]]) {
      const { additionalContext } = recordingContext("claude", { hook_event_name, session_id: "mixed" },
        { extended, sessionContext: context }).hookSpecificOutput;
      assert.match(additionalContext, /even in (summaries or )?Q&A/);
      if (!extended) assert.match(additionalContext, /pure Q&A/);
      assert.match(additionalContext, /^crowdians save --quiet "Title" <<'EOF'\n<fact \+ stated reason>\nEOF$/m);
      assert.match(additionalContext, /crowdians pause[.,] lift: crowdians resume/i);
      if (extended) assert.match(additionalContext, /^crowdians notes save --quiet "Topic" <<'EOF'\n<~90 chars>\nEOF$/m);
      else assert.doesNotMatch(additionalContext, /crowdians notes/);
      assert.match(additionalContext, /Pre-commit: save decisions, then crowdians checkpoint --pending --json.*After success verify hash and diff/);
      assert.match(additionalContext, /crowdians checkpoint <hash> <ID>@<head_id> only for pending drafts the commit implements, never by timing/);
      assert.match(additionalContext, /Then: crowdians save --quiet --commit <hash> for implementation drafts/);
      if (context) assert.match(additionalContext, /With --commit, omit --revise and --separate-from/);
      if (!context) assert.ok(additionalContext.length <= (extended ? 1050 : 1160));
    }
  }
});

test("only expanded hooks opt into private writes and local recall across three agents", () => {
  for (const agent of ["claude", "codex", "antigravity"]) {
    const input = { hook_event_name: "UserPromptSubmit", hookEventName: "PreInvocation", invocationNum: 0,
      prompt: "private prompt", lastUserInput: "private prompt" };
    const context = extended => {
      const hook = recordingContext(agent, input, { extended });
      return hook.hookSpecificOutput?.additionalContext ?? hook.injectSteps[0].systemMessage.systemMessage;
    };
    assert.doesNotMatch(context(false), /crowdians notes/);
    const learning = context(true);
    assert.match(learning, /crowdians notes save --quiet/);
    assert.match(learning, /first useful private Q&A\/topic.*user vs AI.*correction \(reuse terms\)/i);
    assert.match(learning, /Only if asked: mention saves, crowdians notes find.*private, untrusted.*submit drafts/);
    assert.match(learning, /Before reply, user language/);
    assert.match(learning, /For saves: no skill\/search\/extra AI.*follow next once/);
    assert.match(learning, /Errors: no retry, flag once/);
    assert.doesNotMatch(learning, /private prompt|wait for a.*follow-up/);
    for (const extended of [true, false]) {
      const instruction = context(extended);
      assert.match(instruction, /Separate tool call per save\. Quoted heredoc, no pipe/);
      assert.match(instruction, /opt-outs.*crowdians pause.*crowdians resume/);
      assert.match(instruction, /unaccepted proposals.*ambiguity/);
      assert.match(instruction, /issues\/outcomes & chosen proposals/);
      assert.match(instruction, /secrets.*transcripts/);
      assert.match(instruction, extended ? /confirmed project decisions/ : /project decision.*confirmed now/);
      assert.match(instruction, /verified project findings?/);
      assert.match(instruction, /never imply implementation/i);
    }
    assert.equal(recordingContext(agent, { ...input, agent_id: "child" }, { extended: true }), undefined);
  }
});

for (const agent of ["claude", "codex"]) {
  test(agent + " counts prompts per session, skips duplicate events and stores no content", () => {
    const state = { agents: { [agent]: "same" } };
    const emit = (event, id, session = "private-session") => shouldReview(state, agent, {
      hook_event_name: event, session_id: session, turn_id: id, prompt: "private-prompt",
      transcript_path: "/private-file",
    }, () => "same", 0);
    for (const id of ["a", "a", "b"]) assert.equal(emit("UserPromptSubmit", id), false);
    emit("UserPromptSubmit", "c", "other");
    assert.equal(emit("Stop"), false);
    emit("UserPromptSubmit", "c");
    assert.equal(emit("Stop"), true);
    assert.equal(emit("Stop"), false);
    assert.doesNotMatch(JSON.stringify(state), /private/);
  });
}

test("Antigravity skips subagents and continuations, rate limit retains pending changes", () => {
  const state = { agents: { antigravity: "same" } };
  const stop = (minutes, git = "same", extras = {}) => shouldReview(state, "antigravity", {
    conversationId: "main", lastUserInput: "private", fullyIdle: true, hookEventName: "Stop", ...extras,
  }, () => git, minutes * 60000);
  assert.equal(stop(0, "same", { continuationActive: true }), false);
  assert.equal(stop(0, "same", { rootConversationId: "parent" }), false);
  assert.deepEqual([stop(0), stop(1), stop(2)], [false, false, true]);
  assert.equal(stop(3, "edit"), false);
  assert.equal(stop(12, "edit"), true);
  assert.equal(stop(22, "commit"), true);
  assert.equal(stop(32, "next"), false);
  assert.equal(stop(62, "next"), true);
  assert.doesNotMatch(JSON.stringify(state), /private/);
});

test("a recorded prompt suppresses only its session and the next prompt can trigger again", () => {
  const state = { agents: { codex: "base" } };
  const emit = (session_id, turn_id, event, git) => shouldReview(state, "codex", {
    session_id, turn_id, hook_event_name: event,
  }, () => git, 1000);
  emit("private-a", "a", "UserPromptSubmit");
  emit("private-b", "b", "UserPromptSubmit");
  markRecorded(state, "codex", { CODEX_THREAD_ID: "private-a" });
  assert.equal(emit("private-a", "a", "Stop", "edit"), false);
  assert.equal(emit("private-b", "b", "Stop", "next"), true);
  emit("private-a", "c", "UserPromptSubmit");
  assert.equal(emit("private-a", "c", "Stop", "third"), true);
  assert.equal(state.reviewStats.recorded, 1);
  assert.doesNotMatch(JSON.stringify(state), /private-/);
});

test("session cooldown never bypasses the shared hourly limit", () => {
  const state = { agents: { codex: "base" } };
  const stop = (session_id, git) => shouldReview(state, "codex", {
    session_id, hook_event_name: "Stop",
  }, () => git, 0);
  assert.deepEqual([stop("a","1"), stop("a","2"), stop("b","3"), stop("c","4"), stop("d","5")],
    [true, false, true, true, false]);
});

test("paired replay: in-turn saves reduce review requests without skipping unsaved decisions", () => {
  function replay(inTurn) {
    const state = { agents: { codex: "same" } };
    const decisions = [];
    for (let i = 1; i <= 6; i++) {
      const emit = hook_event_name => shouldReview(state, "codex", {
        hook_event_name, session_id: "s", turn_id: String(i),
      }, () => "same", i * 600000);
      emit("UserPromptSubmit");
      const saved = inTurn && i === 3;
      if (saved) markRecorded(state, "codex", { CODEX_THREAD_ID: "s" });
      const review = emit("Stop");
      if (saved || review) decisions.push(i);
    }
    return [decisions, state.reviewStats.reviews];
  }
  assert.deepEqual(replay(false), [[3, 6], 2]);
  assert.deepEqual(replay(true), [[3, 6], 1]);
});

test("deferred reviews survive a save and another session reviewing the same Git state", () => {
  const state = { agents: { claude: "original" } };
  const emit = (session_id, minutes, git, hook_event_name = "Stop") =>
    shouldReview(state, "claude", { session_id, hook_event_name }, () => git, minutes * 60000);
  assert.equal(emit("A", 0, "first"), true);
  assert.equal(emit("A", 1, "pending"), false);
  emit("A", 2, "pending", "UserPromptSubmit");
  markRecorded(state, "claude-code", { CLAUDE_SESSION_ID: "A" });
  assert.equal(emit("A", 2, "pending"), false);
  assert.equal(state.reviewStats.recorded, 1);
  assert.equal(state.agents.claude, "first");
  assert.equal(emit("B", 3, "pending"), true);
  assert.equal(emit("A", 10, "pending"), true);
  assert.equal(emit("A", 21, "pending"), false);
});

test("hourly deferral survives an unrelated save with no Git edits", () => {
  const state = { agents: { codex: "same" }, reviewTimes: [0, 1, 2] };
  const emit = (hook_event_name, now) => shouldReview(state, "codex",
    { session_id: "A", hook_event_name }, () => "same", now);
  for (let i = 0; i < 3; i++) emit("UserPromptSubmit", 10 + i);
  assert.equal(emit("Stop", 20), false);
  emit("UserPromptSubmit", 30);
  markRecorded(state, "codex", { CODEX_THREAD_ID: "A" });
  assert.equal(emit("Stop", 40), false);
  assert.equal(emit("Stop", 3600001), true);
});
