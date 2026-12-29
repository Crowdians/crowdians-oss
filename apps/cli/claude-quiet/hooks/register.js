// Only match single commands with literal arguments. A prefix match could
// also conceal a second command, an expansion or a different redirection.
const literal = /(?:"[^"$`\\\r\n]+"|'[^'\r\n]+'|[a-zA-Z0-9_.가-힣][a-zA-Z0-9_.가-힣-]*)/;
const uuid = /[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}/;
const fullId = new RegExp(`^${uuid.source}$`);
const id = `(?:${uuid.source}|"${uuid.source}"|'${uuid.source}')`;
const stamp = '(?:[a-f0-9]{20}|"[a-f0-9]{20}"|\'[a-f0-9]{20}\')';
const update = `(?: +${id} +--expected-head +${id}| +--distinct-from +${stamp})?`;
const separate = ` +--separate-from +${literal.source}`;
const save = `crowdians +save +--quiet +${literal.source}(?: +--revise|${separate}|${update}(?: +--link +${id})*)`;
const privateId = `note-${uuid.source}`;
const noteId = `(?:${privateId}|"${privateId}"|'${privateId}')`;
const noteUpdate = `(?: +${noteId} +--expected-head +${id}(?: +--correct)?| +--distinct-from +${stamp})?`;
const note = `crowdians +notes +save +--quiet +${literal.source}(?: +--revise(?: +--correct)?|${separate}|${noteUpdate}(?: +--link +${noteId})*)`;
const automatic = `(?:${save}|${note})`;
const heredoc = new RegExp(`^${automatic} *<< *(['"])([a-zA-Z_][a-zA-Z_0-9]*)\\1 *$`);
const print = /printf +(?:'%s(?:\\n)?'|"%s(?:\\n)?")/;
const piped = new RegExp(`^${print.source} +${literal.source} *\\| *${automatic}$`);
const find = new RegExp(`^crowdians +find +--for-update +${literal.source}$`);

function activity({ tool, input }) {
  // Loading the skill is separate from running a manual save or submission.
  if (tool === "Skill" && input?.skill === "crowdians-record") return "skill";
  if (tool !== "Bash" || input?.run_in_background || input?.dangerouslyDisableSandbox ||
      typeof input?.command !== "string") return;
  const command = input.command.trim();
  if (find.test(command)) return "find";
  if (piped.test(command)) return "save";
  const lines = command.split("\n");
  const match = heredoc.exec(lines[0]);
  if (match && lines.length >= 3 && lines.indexOf(match[2]) === lines.length - 1) return "save";
}

function isRecord(item, allowNote = false) {
  return typeof item?.title === "string" && fullId.test(item.head_id) &&
    (fullId.test(item.id) || (allowNote && item.id?.startsWith?.("note-") && fullId.test(item.id.slice(5))));
}

function findResult(items) {
  if (!Array.isArray(items)) return false;
  return items.every(item => {
    if (!isRecord(item)) return false;
    if (items.length > 1) return Object.keys(item).length === 3;
    return Object.keys(item).length === 5 && typeof item.markdown === "string" &&
      Array.isArray(item.links) && item.links.every(link =>
        fullId.test(link?.target_document_id) && Object.keys(link).length === 1);
  });
}

function validPreviewCount(items) {
  if (items.length !== 4) return items.length > 0 && items.length <= 3;
  // A fourth preview is the prior decision after two top matches and
  // one additional match with the opposite editability.
  const editable = items[0].state === "local";
  return (items[1].state === "local") === editable && (items[2].state === "local") !== editable;
}

function reviewResult(kind, stdout) {
  try {
    const value = JSON.parse(stdout);
    if (kind === "find") return findResult(value);
    if (value?.saved !== false) return false;
    if (["duplicate", "deferred"].includes(value.reason)) return Object.keys(value).length === 2;
    return value.reason === "candidates" && Object.keys(value).length === 4 &&
      typeof value.next === "string" && Array.isArray(value.candidates) &&
      validPreviewCount(value.candidates) &&
      value.candidates.every(item => isRecord(item, true) &&
        ["local", "protected", "pending", "registered", "frozen"].includes(item.state) &&
        (item.saved_at === undefined || (typeof item.saved_at === "string" && Number.isFinite(Date.parse(item.saved_at)))) &&
        Object.keys(item).every(key => ["id", "head_id", "title", "state", "text", "saved_at"].includes(key)));
  } catch { return false; }
}

function compact(call, kind) {
  if (!kind || call.isExpanded || call.isErrored || call.isInterrupted) return false;
  if (call.tool !== (kind === "skill" ? "Skill" : "Bash")) return false;
  const output = call.output;
  if (output?.interrupted || output?.stderr || output?.backgroundTaskId) return false;
  if (kind === "skill" || !output) return true;
  if (kind === "save" && !output.stdout) return true;
  return reviewResult(kind, output.stdout);
}

export function register(on) {
  // Result rows only carry a call ID. Never cache a command, title or body.
  const calls = new Map();
  on("ui.render", { component: "ToolUse" }, async ($, e, next) => {
    const call = e.props;
    const kind = activity(call);
    if (!call.tool_use_id || !compact(call, kind)) return next(e);
    calls.set(call.tool_use_id, kind);
    if (calls.size > 256) calls.delete(calls.keys().next().value);
    return $.ui.resolve(e).Box({ children: [] });
  });

  on("ui.render", { component: "ToolResult" }, async ($, e, next) => {
    const result = e.props;
    const kind = calls.get(result.tool_use_id);
    if (!compact(result, kind)) return next(e);
    return $.ui.resolve(e).Box({ children: [] });
  });

  on("ui.render", { component: "ToolGroup" }, async ($, e, next) => {
    const group = e.props;
    if (group.isExpanded || !group.isCallsOnly || !group.calls.length ||
        !group.calls.every(call => compact(call, activity(call)))) return next(e);
    return $.ui.resolve(e).Box({ children: [] });
  });
}
