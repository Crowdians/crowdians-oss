# Crowdians CLI

Save project decisions as local Markdown drafts, submit them for review, and search registered documents.

The CLI requires Node.js 22.24.0 or later and has no external runtime dependencies. Online commands require Crowdians API revision `0015` or later.

## Installation

Install the CLI globally and check the installed version.

```sh
npm install -g @crowdians/cli
crowdians --version
```

The CLI defaults to Crowdians' hosted service. For a different server, follow your site's setup instructions for `CROWDIANS_API_URL` and `CROWDIANS_WEB_URL`.

### Claude Code display

Starting with 0.1.3, npm installs and updates only the CLI. Enabling Claude Code hooks in `crowdians init`, `crowdians agent` or `crowdians agent add claude` also installs [Crowdians Quiet](claude-quiet/README.md) for all projects in the current Claude Code profile, unless you removed it with CLI 0.1.3 or later. Start a new Claude Code session to see the change. Choosing only other agents or using `--no-agent` leaves Quiet alone.

**Removed Quiet with CLI 0.1.2?** That version could delete the plugin folder without saving your choice. To keep Quiet off, run `crowdians quiet remove` once with CLI 0.1.3 or later before enabling Claude Code hooks. This works even if Quiet is already absent.

Quiet hides recognized local recording calls and results in the normal view. Approval prompts, warnings and errors remain visible. The original calls stay in conversation history. Automatic recording still requires a project hook such as `crowdians init --agent claude`. Quiet makes no AI calls and changes no permissions.

- Check `crowdians quiet status` to see the installation state. If a sandbox blocks Quiet, project setup still succeeds. Run `crowdians quiet install` in a regular terminal **without sudo** to install or repair it.
- Ordinary interactive commands such as `crowdians list` refresh an outdated managed copy or resume an interrupted update. If the profile is busy, the next command can retry without delaying your work. The CLI keeps newer and unrecognized versions intact. Background hooks and diagnostics do not update Quiet.
- Quiet leaves linked folders and custom files untouched. See [Quiet installation and recovery](claude-quiet/README.md) for details.
- To turn Quiet off temporarily, use `claude plugin disable crowdians-quiet@skills-dir`. To remove its executable files, run `crowdians quiet remove` before uninstalling the CLI. A small marker prevents older CLI installers from bringing the plugin back. Run `crowdians quiet install` with CLI 0.1.3 or later to opt back in.

### Running from source

For development with MCP, use Node.js 24.24.0 as specified in the root `.nvmrc`.

From the repository root, add `crowdians` to your PATH with `(cd apps/cli && npm link)`. You can also run `node apps/cli/cli.mjs --help` directly.

## Getting started

Run `crowdians init` in your project root to initialize local `.crowdians/` storage without signing in.

1. At **Connect an AI agent now? [Y/n]**, press Enter to choose automatic recording hooks, or `n` to stay manual-only.
2. Use ↑/↓ or `j`/`k` to move, Space to toggle each agent (`Claude Code`, `Codex`, `Antigravity`), and Enter to confirm.
3. On the first project setup with an agent selected, choose the global recording mode (`auto` recommended, `suggest`, or `off`). This mode applies across all worktrees in the project.

To connect a remote Crowdians repository for review submissions or server recall, run `crowdians login` and `crowdians link` (or `crowdians link <UUID>`). If no hooks are configured in the current folder yet, `crowdians link` also offers to connect an AI agent.

To initialize non-interactively, run `crowdians init --agent codex` or `crowdians init --no-agent`.

### Starting from an existing project

After `crowdians init` with an agent enabled (or `crowdians agent add <name>` to refresh an existing setup), you can skip the history and start recording with your next task. To capture earlier decisions once, ask your coding agent:

> Review project files and Git history. List the items to import and the target repository. Also run `crowdians doctor --json` and check whether automatic recording hooks are active for this agent. Ask about missing context, permission to submit, and hook setup (if inactive) in one message. Wait for my reply. Save confirmed items locally, submit only the items I approve with `crowdians submit`, share the web inbox link, and report clearly if automatic recording hooks are still off. Leave unknown reasons and sources out.

If a past ChatGPT or Claude web chat has useful context, ask it the following first. Paste only the summary alongside your request, without exporting the chat.

> Briefly list the decisions we finalized and the reasons we gave. Omit suggestions, sensitive details and code.

### Check sandbox access

Run `crowdians doctor --check-write --json` inside the agent session after setup. The check creates and removes a temporary directory and file beside the index. Look for `indexWritable: true`. This checks local index access only. Hook installation, account storage and server access have separate requirements.

Repeat the check in each new Git worktree. Worktrees usually store records in the main checkout's `.crowdians/`, outside the folder your agent can write to. When you run `init` or `agent add` in a regular terminal from such a worktree or a project subfolder, the CLI offers to add that one folder to your Codex or Claude Code settings. Nothing changes until you confirm. The CLI never asks an agent. For Antigravity, permission profiles and settings it cannot merge safely, it shows what to add instead. All worktrees of a repository share the folder, so each agent needs this once per repository. Removing a hook does not remove the setting.

If the sandbox blocks writes, confirm the directory containing `indexPath` is the project's `.crowdians/` directory. Request access only to that directory. Run `crowdians agent add <name>` in the same folder from a regular terminal and confirm, or merge the setting shown in the error into your existing settings. Adding an agent also enables its recording hook. Never grant access to a credential directory. If the folder does not yet exist, initialize the project from a trusted terminal first. Restart the session if necessary and repeat the check.

- Codex uses `sandbox_workspace_write.writable_roots` in `~/.codex/config.toml` in workspace-write mode. Do not combine it with `default_permissions`. If you use a permission profile, add the folder to that profile.
- Claude Code uses `sandbox.filesystem.allowWrite` in `~/.claude/settings.json` or session options. Project-local settings alone may not apply.
- Antigravity uses `write_file(<absolute directory>)` under `permissions.allow`. The CLI reads it from `~/.gemini/antigravity-cli/settings.json`. In the app, use its permission settings. If Git discovery is blocked, check whether the agent needs `read_file` access to the shared Git metadata. Keep Git metadata read-only.

If account storage is blocked, run `init` or `link` in a regular terminal instead of expanding access to credentials.

The CLI reads Git metadata to identify each linked worktree, including existing Crowdians IDs. It does not create files in Git metadata. Replacing metadata or copying a checkout may reset worktree-specific activity. Shared drafts remain in the index.

### Accounts and repositories

Run `crowdians login` to check your existing CLI sign-in. With `--repo <UUID>` it also checks access to that repository without linking the project. When the current connection covers the request, the CLI returns your account and permissions without opening a browser. To change accounts or permissions, run `crowdians login --reauthorize`. Successful approval replaces the previous account connection on this device.

When approval is needed, the CLI listens briefly on a random port on `127.0.0.1` and uses PKCE (S256). Open the link in the same browser profile and on the same Crowdians host you used to sign in. If the browser does not open, follow the link in the terminal on the same computer. It appears immediately on launch failure or after ten seconds without a callback. A delay never changes the sign-in method.

SSH sessions and machines that cannot open the local listener use device authorization. To use another device or sign in from an isolated container, run `crowdians login --device-code`. If a login is already waiting, stop it with Ctrl+C first and keep the same `--repo` option. Use `--no-browser` to print the code and URL without launching a browser.

Open the approval URL and sign in if needed. Check the account and enter the eight characters shown in your terminal within ten minutes. Never enter a code someone else sent you. Review repository access and permissions before approving. The CLI finishes automatically. A denial ends sign-in. Never paste tokens or callback URLs into chat.

```sh
crowdians whoami       # Show your account, access scope, and permissions
crowdians link --show  # Show the repository linked to this project
crowdians link         # Choose or switch repositories
crowdians logout       # Sign out and revoke access
```

You can authorize account access before creating a repository. The CLI lists only authorized repositories through `GET /api/v1/client/repositories`.

- `account` covers all your current and future repositories. If you also grant `repositories:create`, choose **+ Create new private repository** and enter the name twice. The CLI creates it through `POST /api/v1/client/repositories`.
- `selected` covers only repositories you explicitly approve. Deleting all selected repositories leaves the approved list empty. To add a repository outside this scope, update the authorization on the web.

Running `init` again keeps the current repository. For the initial link in a script, use `crowdians link "$REPOSITORY_ID"` with the full repository UUID. Switching repositories requires confirmation in an interactive terminal. Sync or retry any unconfirmed submissions first. After you confirm, future submissions of unsent drafts go to the new repository. Edits to existing documents become new drafts, and links to documents in the previous repository are removed.

## Recall past decisions

For recent local work, start with `crowdians list --unsent --json` and interpret `saved_at` in your local time zone. For registered decisions, query the server first. Run `crowdians search "keyword"`, then `crowdians read <document_id>` with the full UUID from search. This returns the latest registered revision, including web edits.

Use `crowdians find` and `crowdians show` only for unsent local drafts. For a `pending` or `registered` item, run `crowdians sync` if needed to check its status, then use `crowdians read <document_id>` once registered. If the server is unavailable or registration is pending, do not treat local history as the latest registered text.

## Local drafts

Use `crowdians save --provider chatgpt "Title" < decision.md` only when the user identifies the origin. The supported values are `claude`, `codex`, `chatgpt`, `gemini`, `cursor`, `antigravity`, `human` and `unknown`. The recording agent is stored separately. Omit the flag when the origin is unspecified.

The following commands work offline. Set `ID` to the UUID printed by `save` or its unique first eight characters. Set `HEAD_ID` to the full `head_id` from `list --json` before updating a draft. Agents must supply `--expected-head` when editing.

```sh
crowdians save "Show shipping costs in the cart" < decision.md
crowdians list
crowdians find "shipping"
crowdians show "$ID"
crowdians list --json
crowdians save "Show estimated shipping costs" "$ID" --expected-head "$HEAD_ID" < revised.md
crowdians save "Free shipping threshold" --link "$ID" < related.md
crowdians list --unsent
```

`list` shows local drafts and submission history. `list --unsent` shows only drafts awaiting submission. Repeat `--link` for additional references. Use `crowdians discard "$ID"` to discard unsent changes. An interactive terminal asks for confirmation first. Pass `--yes` or `-y` to skip it. Non-interactive runs discard immediately.

`crowdians find 배송비 결정` matches all words in any order across the latest title and body, ignoring case and normalizing Unicode. It also matches “배송비 표시를 결정했다”. `crowdians find --for-update 배송비` returns unsent matches as JSON. For a single match it includes the latest body and links alongside the IDs needed for a safe update.

`crowdians save --quiet "Title"` is the automatic path. A successful write returns no output after verification. A zero exit with `{"saved":false,...}` means no write. Errors and warnings remain visible. An event log warning after a verified save does not require another save. Explicit saves omit `--quiet`.

- Under the project lock, the CLI compares the proposal with the latest visible local text, including cached submission history. It compares normalized words and Korean character pairs, ignoring numbers for matching. It never fetches server content for automatic recording. Different wording can still miss a match.
- If the decision is still current, an identical retry in the same session reuses the original revision. An exact repeat from another session returns `duplicate` without taking ownership. A newer linked or similar record can indicate a reversal. In that case, the last preview shows the earlier identical decision for context. When possible, the other previews show both an editable and a read-only match. Update only the decision being reversed. If that record is read-only, save a confirmed reversal separately and leave unrelated local drafts intact.
- A possible match normally returns `candidates` with up to three previews and their save times. Ties favor editable local drafts, then more recent records. For a possible reversal, the CLI keeps the two highest-ranked matches. If both are editable or both are read-only and the other kind is available, the CLI adds its best match. Only then does the earlier identical decision appear as a fourth preview. The agent may follow up once. If unclear, it stops.
- For the same short local decision, repeat the save with the draft ID and `--expected-head <UUID>`. The CLI preserves links. It refuses automatic replacement of long or structured text, manual Markdown edits, another worktree's draft, or submitted and frozen records. Stale updates return `deferred`.
- For a distinct decision, repeat the original input with the returned `--distinct-from` value. Add `--link <ID>` for a related local draft or a change to a registered document. The CLI rechecks the proposal and matches under lock, ignoring outer whitespace in the title and body. The response reports any omitted matches and the check covers their IDs and revisions too. For a confirmed change to a protected, frozen or pending draft, save a separate draft without a link. If the target is unclear, stop. A submitted record's local text can be older than the web version.

## Link commits to draft revisions

Before a group of Git commits, run `crowdians checkpoint --pending --json` to list new or edited local drafts in the current session. Match each commit to the relevant drafts. After a successful commit, use its actual local hash and the revision IDs from that list.

```sh
crowdians checkpoint "$HASH" "$ID@$HEAD_ID" "$OTHER_ID@$OTHER_HEAD_ID"
crowdians checkpoint "$NEXT_HASH" "$ID@$HEAD_ID"
```

One commit can cover several drafts. Reuse the original pairs for multiple commits in one group. A changed revision rejects the entire operation. Repeating a link does not duplicate it. A later edit keeps the links and makes the new revision pending again. The latest revision can carry up to 20 commits. This is local only. It neither creates Git commits nor submits drafts. When you submit a draft, each linked commit is sent as its hash, the first line of its message, and its GitHub repository URL if known. The first line is left out when it looks sensitive, or for the whole batch when the batch would otherwise exceed 64 KiB.

Agents must use the same CROWDIANS_AGENT and conversation for saves and checkpoints. The CLI recognizes CODEX_THREAD_ID, CODEX_SESSION_ID, CLAUDE_CODE_SESSION_ID, CLAUDE_SESSION_ID and ANTIGRAVITY_CONVERSATION_ID. When unavailable, pass a fresh per-conversation CROWDIANS_SESSION_ID from the first save onward. Only its agent-scoped digest is kept locally. A terminal without a session can use plain draft IDs for its own manual drafts. Earlier agent drafts without a session cannot be automatically attributed. Use explicit `save --commit` or `submit --commit` for those drafts.

## Submit & search

Check the destination name and ID with `crowdians link --show`. Review the drafts, links, and commits before answering **Submit for review? [y/N]**. Pressing Enter cancels the submission. After submission, open the web review queue to register the documents.

```sh
crowdians submit "$ID" "$OTHER_ID"  # Include linked unsent drafts in the same batch
crowdians sync                      # Refresh submission status
crowdians list --sync               # Refresh status and list local records
crowdians search "shipping"
crowdians read "$DOCUMENT_ID"       # Use the full document UUID from search
```

A batch can contain 1 to 10 drafts, up to 64 KiB total. Use `crowdians submit --all` to submit all unsent drafts. If you lose the response to a batch, run `crowdians submit --retry`. For a single draft submitted without batching, retry with the same ID.

Use `--json` for JSON results. Piping stdout also selects JSON. Both disable interactive prompts. For non-interactive submission, review the repository and drafts and pass `--yes` only for drafts the user explicitly requested to submit. Submissions include earlier unsent revisions. Review them before submitting. Agents report the outcome of explicit requests and omit automatic save messages.

For a document deleted on the web, run `crowdians cleanup "$ID"` to see which local records reference it. Add `--confirm` to remove its local history and index.

## Agent hooks

Run `crowdians agent` to change your selection. Initial suggestions come from `~/.claude`, `~/.codex`, and `~/.agents`. Later runs show your saved choices.

```sh
crowdians agent add codex
crowdians agent remove codex
crowdians init --agent claude,codex --agent antigravity
crowdians init --agent all
```

Explicit `--agent` options leave other hooks in place. Use `--no-agent` or `--no-hooks` to skip hook setup. In non-interactive mode or with explicit flags, `init` skips the wizard. It initializes local storage, links a repository if you pass `--repo`, and installs any hooks you specify.

- [Codex](https://developers.openai.com/codex/hooks/) uses `.codex/hooks.json`. Enable Hooks once per device in Codex settings. Trust the project folder, then open `/hooks` in Codex CLI. Review and approve the project’s `crowdians hook codex` entries for UserPromptSubmit and Stop. Start a new session. New worktrees and changed hooks can require another review.
- [Claude Code](https://code.claude.com/docs/en/hooks) uses `.claude/settings.local.json`. Check hook permissions and trust the project folder when you first open it in Claude Code.
- [Antigravity](https://antigravity.google/docs/hooks/) uses `PreInvocation` and `Stop` in `.agents/hooks.json` and shares the recording skill with Codex. Gemini CLI uses a different hook format.

Agent setup checks all selected hook settings and skills before writing any of them. If a conflict blocks one agent, resolve it or repeat the command with just the agents you want to set up. A failed hook change leaves the project and its repository link available. Check installed hook files with `crowdians doctor --json`. To check approvals, run `crowdians doctor --check-codex --json` in the same Codex profile. This asks the local Codex app server for hook metadata without starting a model session. Check `codexHookTrust` for `trusted`. If unavailable, inspect `/hooks` manually.

After upgrading the CLI, run `crowdians doctor` in each worktree. Reinstall each previously enabled agent with `crowdians agent add <name>` to update its hooks and managed skill. Older Antigravity installations with only Stop cannot record automatically until updated. Review custom skills yourself. Restart the agent and review its hook permissions if needed.

Use `crowdians mode` to inspect the project mode. You can ask for a local save in any mode. Only an explicit submission request sends drafts to the review queue.

- `auto` (default) gives the current agent a self-contained instruction before it answers. This uses the current conversation to resolve a confirmation or correction, without loading the setup, submission and commit skill. Unclear references wait for a later turn. Codex and Claude Code use UserPromptSubmit. Antigravity uses the first PreInvocation. The agent can save confirmed decisions and verified outcomes during the task. Stop never asks it to continue. Check `crowdians list --unsent` for anything the agent may have missed.
- `suggest` only reminds you after three user turns or a Git change, at most once per session every ten minutes and three times per rolling hour per worktree. Antigravity counts idle stops with user input, excludes errors and continuations, and may not display the reminder.
- `off` skips hook processing entirely.

Agents may show commands, request permission or make further model calls after running a tool. Crowdians does not start a separate model. If you want fewer permission prompts, allow only the specific local commands you trust (`find`, `show`, `list --unsent`, `save`) in your agent. Keep submission and deletion approvals separate. If a write is blocked, the agent should flag it once and avoid further automated attempts until resolved.

When `CROWDIANS_AGENT` is unset or empty, `save` checks the Claude Code, Codex and Antigravity runtime environment. `CODEX_HOME` alone does not identify a session. To identify the recording agent manually, use a command such as `CROWDIANS_AGENT=antigravity crowdians save "Shipping costs" < decision.md`. In Claude Code, leave it out. Claude Code is detected automatically and asks for approval whenever a variable precedes the command.

### Experimental session rules and revisions

To try the prototype, install the project hook with `CROWDIANS_EXPERIMENTAL_CONTEXT=1 crowdians agent add codex` (or substitute `claude` or `antigravity`). Restart the agent and review its hook permissions. To revert, run `crowdians agent add codex` with the variable unset and start a fresh session. This does not change your recording mode or enable personal notes.

In auto mode, SessionStart sends the recording rules. Each prompt activates them for that turn only. Rules refresh on a new SessionStart, a scope change, return from a paused prompt, or after one hour. Antigravity also refreshes after eight prompts or when its step counter moves back. A missing session ID or unusable cache falls back to full per-turn instructions. A disposable file under `.crowdians/record-context-*.json` holds hashes, expiry and counters. It contains no conversation text.

The agent chooses how to save on the first call. A new subject needs only a title. A related but independent decision can use `crowdians save --quiet "Guest expiry" --separate-from "Member expiry"`. This creates a separate draft and leaves the original intact. For personal topics, `crowdians notes save --quiet "ETag" --separate-from "HTTP caching"` creates a new note with a link to the original. Other possible duplicates still require review.

For a clear change, the agent can use `crowdians save --quiet "Exact original title" --revise` with the full revised paragraph on stdin. The CLI checks all current titles. A unique exact title can identify the target even when other titles are similar. Both shortcuts require a matching session, worktree, document and editable revision. Ambiguous or stale references return the existing review result or defer the write. Losing the note index also loses its shortcuts.

Extended mode keeps useful one-off topics. The agent skips reconfirmations and routine follow-ups. For a material exception, `crowdians notes save --quiet "Exact original title" --revise` appends only the new detail. Add `--correct` for a correction. Topic selection still depends on the agent. Check the saved content before submission.

### Reduce command previews in Antigravity

Start the [Antigravity CLI](https://antigravity.google/docs/cli/reference/) in your project with a temporary display setting.

```sh
agy --settings '{"verbosity":"low"}'
```

This setting reduces detail for **all tools** in that session. In Antigravity CLI 1.6.4, a command and part of the note title can remain visible even after the answer appears. Expanding a tool call or viewing an approval prompt may reveal more. The setting leaves permissions, saved settings and recording mode unchanged. Start the next session with `agy` to use your usual display settings. Crowdians Quiet is specific to Claude Code.

## Personal learning notes (opt-in)

Run these commands in an initialized project. Existing projects keep their current recording behavior. Enable extended recording separately in each project where you want the current agent to save useful learning questions and answers, including explanations you have not verified.

```sh
crowdians mode auto --scope extended
crowdians mode
crowdians notes
crowdians notes find "React state"
crowdians notes open
crowdians mode auto --scope essential
```

The scope persists across mode changes. Switching back to essential or turning hooks off keeps existing notes. Explicit saves and local lookups work in every mode. Run `crowdians pause` to suspend automatic saves and reminders, and `crowdians resume` to resume them. The CLI uses the current agent session if one is available and reports a project-wide pause otherwise. Resume from the same session or, for a project-wide pause, from an ordinary terminal. When a session is paused, automatic writes without a session identity are also blocked. Check the cause with `crowdians mode`. If you cannot return to the original session, use `crowdians resume --all` to explicitly clear all pauses in this project, including other active sessions. Pauses never expire automatically.

The agent can save the first useful answer to a learning question, even if the conversation ends there. It should keep one short question and answer per topic, skip routine follow-ups and record corrections. The agent still decides what to save and may miss a topic or a later detail. Each tool call can add latency and model usage.

### Find and maintain your notes

Use `crowdians notes open` for the project folder or `crowdians doctor --json` for its parent directory (`notesPath`). If sandbox access is blocked, enable extended recording in a regular terminal first. Allow access only to that project's notesPath, never the account or credentials directory.

```sh
printf '%s\n' 'The user asked about shared state. The agent explained Context.' | crowdians notes save "React state"
crowdians notes show <note-ID> --json
crowdians notes links <note-ID>
crowdians notes backlinks <note-ID>
crowdians notes history <note-ID>
crowdians notes show <note-ID> v1
crowdians notes delete <note-ID> --yes
```

Use the full `note-<UUID>` or its unambiguous `note-12345678` prefix. The first Markdown heading supplies the display title. Keep the filename unchanged. To connect another note, use `--link <note-ID>` when saving. The generated `[[note-<UUID>|Title]]` link keeps its identity across title changes. You can also type `[[Title]]` for a unique existing note. Ambiguous titles stay unresolved. Backlinks are derived from the latest outgoing links. Similarity alone never creates a link.

To add context, read the current `head_id` with `notes show --json` and send only the new text on stdin to `crowdians notes save "Title" <note-ID> --expected-head <head_id>`. Add `--correct` for a correction. The old text and earlier revisions are preserved. The next note command that scans Markdown imports external edits as protected user revisions. Only the version observed at each scan can be saved. Automatic writes cannot change a user-edited note. If needed, create a related note instead.

### Privacy and recovery

Personal Markdown, revision snapshots and the rebuildable index live in `$CROWDIANS_HOME/projects/<project-key>/` (default home `~/.crowdians`). Keep the account folder outside your checkout. Linked worktrees sharing a project index also share the personal store. The project key uses the canonical shared root and a random namespace in the local project state. Changing the remote repository preserves this store. A moved checkout or reset local state may select a new folder. Back up the old notesPath and local state before moving or removing the project.

The `notes/` directory contains the current Markdown and `history/` contains private snapshots. If the search cache is damaged, close any running CLI operations and delete only `notes-index.json`. The next scan rebuilds it. A blocked entry in the note list shows only an ID and reason. Review its Markdown and history locally. Sensitive or unreadable notes stay out of automatic matching and search. Other notes remain accessible. Use `notes delete` for permanent removal including snapshots and recognized interrupted writes. Unknown files in a history directory must be moved before deletion. Removing just the Markdown in an editor leaves history on disk. Deleting a target does not rewrite text or links in other notes, backups or agent transcripts.

Personal notes are separate from drafts, submission history, events, server search and `submit --all`. Local files are plaintext. An agent can see excerpts when resolving similar notes or looking up personal history. Your model provider and terminal may retain tool calls even with Quiet enabled. Filters reject common credential formats but cannot identify every secret. Avoid sensitive input and use `mode off` for sensitive work.

## Configuration and storage

Set `CROWDIANS_API_URL` and, for review links, `CROWDIANS_WEB_URL` during setup. Once `init` or `link` verifies access, the CLI saves the API URL, optional web origin, and repository UUID in `$CROWDIANS_HOME/endpoints/<project-root-hash>.json` (default home `~/.crowdians`). The CLI ignores URLs in project-local `.crowdians/state.json`. Keep `CROWDIANS_HOME` private and outside the project (directories `0700`, files `0600`).

Explicit environment variables take precedence, followed by the saved project settings. The default API is `https://api.crowdians.com/api/v1`. If the API differs from the saved URL, remote repository commands stop. Unset the override or sign in to the new API and confirm the switch with `crowdians link` in an interactive terminal. This applies even when both servers use the same repository UUID. Each server keeps separate submission history and receipts. Local commands such as `show` still work offline.

For an older or moved project without saved settings, set `CROWDIANS_API_URL` to the original server and run `crowdians link <UUID>`. The next `submit` with an explicit API URL also saves the settings once it verifies access. If the settings file is invalid or the repository UUID differs from the local link, set the correct API URL and run `crowdians link <UUID>` to repair it. With invalid settings, `logout` uses the explicit API URL or the default API.

CLI sign-in prefers the OS credential store. File storage uses `$CROWDIANS_HOME/credentials`. An explicit `CROWDIANS_CLI_TOKEN` takes precedence and always requires an explicit `CROWDIANS_API_URL`. Unset the token before signing in on the device. Legacy single-repository connections remain limited to that repository. The web app revokes connections through `DELETE /api/v1/connections/clients/{grant_id}`.

Reading documents requires `documents:read`. Submitting and syncing require `candidates:submit`. Repository creation is disabled by default and cannot be the only permission granted.

Running `init` or `link <UUID>` creates `.crowdians/.gitignore` containing `*`. This excludes `state.json`, `events.jsonl`, and the temporary `lock` directory from Git without changing the root `.gitignore` or `.git/info/exclude`. The state file stores drafts, repository settings, submission history, and receipts in plain text. Never save raw transcripts or secrets.

In Git, worktrees with an identifiable main checkout share the main worktree’s `.crowdians/` directory, project endpoint, repository binding, recording mode, and submission history. When Git lists only a metadata directory as the primary checkout (bare repositories or some `--separate-git-dir` setups), each worktree keeps its own local index and settings. A separate clone has its own index. Agent selection, automatic review activity, Git changes, and checkpoint selection stay local to each worktree. Enable the agent in each new worktree with `crowdians agent add codex` or the corresponding command. Codex can load the main checkout’s `.codex/hooks.json` even when started in a linked worktree. In that case run `crowdians agent add codex` in the main checkout as well, then review `/hooks` and run `crowdians doctor --check-codex` in the linked worktree. A trusted main hook still needs recording enabled in the current worktree. Check for `HOOK_NOT_ENABLED` alongside `codexHookTrust`. Switching the repository affects all worktrees sharing that index. If a linked worktree or project subdirectory already has an independent index, use `doctor` to locate it and `list`, `find` or `show` to inspect it. Writes are blocked to protect both copies. Follow the recovery steps below before writing to the shared index.

**Before removing a worktree**, run `crowdians doctor --json` and check `indexPath`. If the index is inside the worktree, `git worktree remove` can delete the entire ignored `.crowdians/` directory, including unsent drafts, even without `--force`. Back up that directory outside the worktree and verify the copy before removal.

Bare repositories (including a bare `.git` directory) use a local index per worktree. An older index in the bare repository’s containing folder is read-only. Use `doctor`, `list` and `show` there to inspect it. A linked checkout without its own index reports that older index before initialization. To recover drafts from a read-only index, follow these steps.

1. Run `crowdians list --unsent` and inspect each draft with `crowdians show <ID>`. Keep the latest Markdown and title for each draft you need.
2. Back up the entire old `.crowdians/` directory outside the worktree. Verify the backup, then move the old directory aside.
3. In the destination worktree, run `crowdians init` if needed. Check `crowdians doctor --json` and `crowdians list` to confirm the destination and avoid duplicates.
4. Recreate missing drafts with `crowdians save "Title" < draft.md`. This creates new IDs. Keep the backup for original history, links and receipts.

Use `crowdians doctor --json` to find the active index. Edit the body of an unsent draft in the `draft_path` reported by save or list (`.crowdians/drafts/<UUID>.md`). The next draft command imports the edit as a revision, retaining links and commits. To change titles and links use `save`. Never edit the index directly. Deleting the Markdown file does not discard a draft. Use `crowdians discard` instead. Finish editing before submitting. If a response is lost, a single submission retries the original revisions before sending newer edits. A commit specified with `save --commit` after a timeout stays on the new revision, leaving the pending request unchanged. A batch retry sends only the original batch and leaves newer edits unsent. Check warnings for invalid files or edits made during submission.

Outside Git, local commands use the nearest ancestor's `.crowdians/state.json`. Older records in `~/.crowdians/<hash>/` are not migrated automatically. For permission errors, check the reported path and the sandbox's write permissions.

Run `npm test` from `apps/cli` to run the test suite.

### Local diagnostics

Run `crowdians doctor` or `crowdians doctor --json` in the project. The command reads local metadata only. An available login means unexpired refresh metadata, with server reachability and access still unverified. Check the home source and API before signing in again. A different account directory cannot be discovered automatically. Use the same CROWDIANS_HOME for every invocation. A saved API mismatch blocks submission until you restore the intended settings. No automatic switching or retries occur.

Check for missing Markdown files and unindexed files in `doctor`. A normal `crowdians list` restores missing bodies from the index. Back up unindexed files before inspecting them. The CLI never imports them automatically.

`HOOK_NOT_ENABLED` means the agent is configured in a different worktree. By default, explicitly removed hooks are excluded. If the main checkout has a Codex hook, `doctor --check-codex` also reports `HOOK_NOT_ENABLED` when you explicitly removed the hook in the current linked worktree. If an installed hook cannot read the index, it asks the current agent to suggest `crowdians doctor` once in the conversation. Back up the project data before repairs. Removing a hook leaves linked and unreadable skills untouched.

The local metrics in `suggest` mode count review requests, skips after recording, cooldown skips, hourly limits, mismatched turn IDs and idle stops. They contain no conversation content. The ten-minute cooldown applies per session, with a shared limit of three requests per hour. Suppression requires matching session information from the CLI and hook.
