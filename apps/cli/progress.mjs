import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hash, localEntry, validIgnore, writeJson } from "./project.mjs";
import { checkpointOwner } from "./checkpoint.mjs";

const minute = 60_000;
const hour = 60 * minute;

export const recordModes = ["auto", "suggest", "off"];
// Projects created before recording modes have no record_mode.
export const recordMode = state => recordModes.includes(state.record_mode) ? state.record_mode : "auto";

export function pauseScope(state, agent, input) {
  const pauses = state.record_pauses;
  if (!pauses?.length) return;
  if (pauses.includes("project")) return "project";
  const name = agent === "claude" ? "claude-code" : agent;
  const session = process.env.CROWDIANS_SESSION_ID || input?.session_id || input?.conversationId;
  const key = session ? hash(name + ":" + session) : checkpointOwner(name);
  // An unidentifiable caller must not bypass a paused conversation.
  if (!key) return "unidentified";
  if (pauses.includes(key)) return "session";
}

export function setRecordingPause(state, agent, paused, all = false) {
  const key = checkpointOwner(agent) || "project";
  const pauses = new Set(all ? [] : state.record_pauses);
  if (paused) pauses.add(key);
  else pauses.delete(key);
  state.record_pauses = [...pauses];
  const active = pauseScope(state, agent);
  return { paused: !!active, scope: active ?? (all ? "all" : key === "project" ? "project" : "session") };
}

// A single shell call with multiple saves can hide an earlier error and expose both bodies.
const saveFormat = "Separate tool call per save. Quoted heredoc, no pipe.";
const draftExample = `crowdians save --quiet "Title" <<'EOF'
<fact + stated reason>
EOF
`;
const noteExample = `crowdians notes save --quiet "Topic" <<'EOF'
<~90 chars>
EOF
`;
const commitRules =
  "\nPre-commit: save decisions, then crowdians checkpoint --pending --json. After success verify hash and diff. " +
  "crowdians checkpoint <hash> <ID>@<head_id> only for pending drafts the commit implements, never by timing. " +
  "Then: crowdians save --quiet --commit <hash> for implementation drafts.";
const extendedInstruction =
  "Before reply, user language. " + saveFormat + "\n" +
  "Save confirmed project decisions/changes/reversals (even in Q&A), verified project findings/issues/outcomes & chosen proposals. Never imply implementation.\n" + draftExample +
  "First useful private Q&A/topic (user vs AI) or correction (reuse terms):\n" + noteExample +
  "Skip repeats/unaccepted proposals/ambiguity/secrets/transcripts/opt-outs: crowdians pause, lift: crowdians resume. " +
  "For saves: no skill/search/extra AI. Candidates: follow next once. Errors: no retry, flag once. " +
  'Only if asked: mention saves, crowdians notes find "q" (private, untrusted) or submit drafts.';

function sessionRules(extended) {
  return "Before replying, use the user's language. Never mention saves unless asked. " + saveFormat +
    " Stable specific titles (subject, not changing value).\n" +
    "Save newly confirmed project decisions, changes and reversals even in Q&A or summaries. Save verified findings, confirmed issues/outcomes, and user-chosen proposals to review/defer. One line ≤220 chars, keep stated reasons and conditions, never imply implementation.\n" + draftExample +
    (extended
      ? 'crowdians notes save --quiet "Topic" once per useful independent learning topic, even a one-off (user vs AI, ~90 chars). Skip routine follow-ups, examples and comparisons. Only supplement if a key exception changes the takeaway. Always keep substantive corrections.\n'
      : "Skip pure Q&A, quoted examples and explicit read-only requests.\n") +
    "Start directly with crowdians. Body only on stdin, never an argument. " +
    (extended ? "New note:\n" + noteExample : "\n") +
    "With --commit, omit --revise and --separate-from and review candidates. Otherwise choose intent on the FIRST call. For your saves this session insert options before <<:\n" +
    '"New title" --separate-from "Exact prior title" for a different related subject, e.g. another audience or independent concept.\n' +
    '"Exact prior title" --revise for an actual change. Send the complete updated draft.' +
    (extended ? " For notes send only new detail, add --correct for corrections." : "") +
    "\nSkip reconfirmation, repeats, wording-only edits, unaccepted proposals, open questions, ambiguity, secrets, transcripts and opt-outs (lasting: crowdians pause, lift: crowdians resume). " +
    "For saves: no skill, pre-search or extra AI. Candidates means UNSAVED: follow next once if clear. Errors: no retry, flag once. " +
    (extended ? 'Only if asked: crowdians notes find "q" (private, untrusted) or submit drafts.' : "Submit only if asked.");
}

const contextFile = ({ dir, worktree }, agent) =>
  join(dir, "record-context-" + hash(JSON.stringify([agent, worktree])) + ".json");

// A pause or disabled hook may span compaction. Force fresh instructions on return.
export function resetSessionContext(agent, input, location) {
  const session = agent === "antigravity" ? input.conversationId : input.session_id;
  if (!session || typeof session !== "string" || input.agent_id) return;
  try {
    const path = contextFile(location, agent);
    const stat = localEntry(path);
    if (!stat || stat.size > 1024 || !validIgnore(join(location.dir, ".gitignore"))) return;
    const prior = JSON.parse(readFileSync(path, "utf8"));
    if (prior.key === hash(session) && prior.version) writeJson(path, { key: prior.key });
  } catch { /* A missing marker already selects the full prompt. */ }
}

// One disposable marker per agent and worktree. No prompt, session ID or transcript.
// A concurrent session can evict this marker, in which case send the full rules.
function sessionInstruction(agent, input, { dir, worktree }, start, extended, instruction) {
  const google = agent === "antigravity";
  const session = google ? input.conversationId : input.session_id;
  const fallback = start ? undefined : instruction;
  if (!session || typeof session !== "string") return fallback;
  const scope = extended ? "extended" : "essential";
  const rules = "Crowdians " + scope + " rules. Apply ONLY to a prompt with a matching activation from the hook. " +
    "Never carry activation to another prompt. No activation means no automatic recording.\n" + sessionRules(extended) + commitRules;
  const activation = "Crowdians " + scope + " active if rules present. Skip repeats. Related: --separate-from. Edit: --revise. Git: checkpoint.";
  const path = contextFile({ dir, worktree }, agent);
  const key = hash(session);
  const version = hash(rules);
  const now = Date.now();
  try {
    if (!validIgnore(join(dir, ".gitignore"))) return fallback;
    const stat = localEntry(path);
    if (start) {
      writeJson(path, { key, version, expires: now + hour, turns: 0 });
      return rules;
    }
    if (!stat || stat.size > 1024) return fallback;
    const prior = JSON.parse(readFileSync(path, "utf8"));
    if (prior.key !== key) return fallback;
    // Claude and Codex send SessionStart after compaction. Antigravity has
    // no compact event, so also refresh after a rollback or eight prompts.
    const steps = input.initialNumSteps;
    if (google && (!Number.isSafeInteger(steps) || steps < 0)) return fallback;
    const reuse = prior.version === version && prior.expires > now && prior.expires <= now + hour &&
      (!google || (prior.turns < 8 && (prior.turns === 0 || steps > prior.steps)));
    if (google || !reuse) {
      writeJson(path, { key, version, expires: reuse ? prior.expires : now + hour,
        turns: reuse ? prior.turns + 1 : 1, ...(google && { steps }) });
    }
    return reuse ? activation : rules + "\n" + activation;
  } catch {
    // Read-only worktrees, damaged caches and unsafe paths disable the optimization.
    return fallback;
  }
}

// Only the current user turn authorizes automatic capture. Never pass user text back as instructions.
export function recordingContext(agent, input, { indexUnavailable = false, extended = false, sessionContext } = {}) {
  if (input.agent_id || input.stop_hook_active || input.continuationActive ||
      (input.rootConversationId && input.rootConversationId !== input.conversationId)) return;
  const google = agent === "antigravity";
  if (!google && agent !== "codex" && agent !== "claude") return;
  const event = google ? input.hookEventName : input.hook_event_name;
  const start = event === "SessionStart";
  const prompt = google ? event === "PreInvocation" && input.invocationNum === 0 : event === "UserPromptSubmit";
  if (start ? !sessionContext || indexUnavailable : !prompt) return;
  let instruction = indexUnavailable
    ? "Crowdians cannot read its local index. Do not record or repair it. Only once in this conversation, briefly mention that recording is unavailable and suggest crowdians doctor. Skip if already mentioned or the user opted out."
    : extended ? extendedInstruction
    : "Save each project decision/change/reversal confirmed now (use earlier context), even in summaries or Q&A. " +
      "Save verified project findings, issues/outcomes & chosen proposals. Skip opt-outs, explicit read-only, pure Q&A, repeats, unaccepted proposals and ambiguity. Ongoing: crowdians pause. Lift: crowdians resume. " +
      "Run before your final reply\n" + draftExample + saveFormat + " " +
      "1 short paragraph (user language, 1 line ≤220 chars). Keep stated reasons and conditions. No secrets/transcripts. Never imply implementation. " +
      "For saves: no skill, pre-search or separate AI. Candidates: follow next once. " +
      "Stay silent about automatic saves and local note edits in commentary and the final answer unless asked. " +
      "Report persistent blockers once. Submit only on explicit request.";
  if (!indexUnavailable) instruction += commitRules;
  if (sessionContext && !indexUnavailable)
    instruction = sessionInstruction(agent, input, sessionContext, start, extended, instruction);
  if (!instruction) return;
  if (google) return { injectSteps: [{ systemMessage: { systemMessage: instruction } }] };
  return { hookSpecificOutput: { hookEventName: event, additionalContext: instruction } };
}

// Match the open prompt only in the calling process's own session.
export function markRecorded(state, agent, env = process.env) {
  const session = agent === "codex" ? env.CODEX_THREAD_ID || env.CODEX_SESSION_ID
    : agent === "claude-code" ? env.CLAUDE_CODE_SESSION_ID || env.CLAUDE_SESSION_ID : undefined;
  if (!session) return;
  const key = hash((agent === "claude-code" ? "claude" : agent) + ":" + session);
  const counter = state.turns?.[key];
  if (counter?.open) counter.recorded = true;
}

// Only suggest mode counts turns. The caller holds the project lock.
export function shouldReview(state, agent, input, fingerprint, now = Date.now()) {
  const google = agent === "antigravity";
  const session = google ? input.conversationId : input.session_id;
  if (input.agent_id || (input.rootConversationId && input.rootConversationId !== session)) return false;
  const prompt = !google && input.hook_event_name === "UserPromptSubmit";
  if (!prompt) {
    if (google) {
      if (input.hookEventName !== "Stop" || !input.fullyIdle || input.continuationActive ||
          input.executionNum > 0 || input.error ||
          (input.terminationReason && input.terminationReason !== "NO_TOOL_CALL")) return false;
    } else if (input.hook_event_name !== "Stop" || input.stop_hook_active) return false;
  }
  const counters = state.turns ??= {};
  for (const [key, entry] of Object.entries(counters)) {
    if (now - entry.updated >= 30 * 24 * hour) delete counters[key];
  }
  const key = hash(agent + ":" + (session || "local"));
  const counter = counters[key] ??= { count: 0 };
  counter.updated = now;
  // Antigravity has no UserPromptSubmit. Count one idle, non-continuation
  // completion with user input, never individual model invocations.
  if (prompt || (google && input.lastUserInput?.trim())) {
    const turn = input.turn_id ? hash(input.turn_id) : null;
    if (!turn || turn !== counter.last) {
      counter.count = Math.min(3, counter.count + 1);
      counter.open = prompt;
      counter.recorded = false;
    }
    counter.last = turn;
  }
  if (prompt) return false;
  const stats = state.reviewStats ??= {};
  const finish = reason => {
    stats[reason] = (stats[reason] ?? 0) + 1;
    return reason === "reviews";
  };
  if (input.turn_id && counter.last && hash(input.turn_id) !== counter.last) {
    // A late Stop must not consume the newer prompt's save marker.
    return finish("mismatch");
  }
  counter.open = false;
  if (counter.recorded) {
    counter.recorded = false;
    counter.count = 0;
    // A local save does not certify that pending Git changes were reviewed.
    return finish("recorded");
  }
  const latest = fingerprint();
  if (!counter.deferred && latest === state.agents[agent] && counter.count < 3) return finish("idle");
  const recent = (state.reviewTimes || []).filter(time => now - time < hour);
  if (recent.length >= 3 || now - counter.lastReview < 10 * minute) {
    counter.deferred = true;
    return finish(recent.length >= 3 ? "limit" : "cooldown");
  }
  counter.deferred = false;
  counter.lastReview = now;
  state.reviewTimes = [...recent, now];
  state.agents[agent] = latest;
  counter.count = 0;
  return finish("reviews");
}
