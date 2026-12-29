# Crowdians Quiet for Claude Code

Quiet changes how Claude Code draws local recording activity. It does not enable recording, change permissions, call AI or send data.

## Installation and removal

With CLI 0.1.3 or later, installing the npm package leaves the Claude Code directory alone. Enabling Claude Code hooks during setup or running `crowdians agent add claude` installs Quiet in `~/.claude/skills/crowdians-quiet` for all projects in this profile, unless you removed it with CLI 0.1.3 or later. An absolute `CLAUDE_CONFIG_DIR` replaces `~/.claude` when set. Start a new Claude Code session for changes to take effect. Use a version that supports skills-directory plugins and UI mods. Organization policy and existing plugin settings still apply.

CLI 0.1.2 could remove Quiet without saving your preference. If you removed it with that version and want it to stay off, run `crowdians quiet remove` once with CLI 0.1.3 or later before enabling Claude Code hooks.

- Run `crowdians quiet status` to inspect the files. Use `claude plugin list` to check whether Claude Code enabled `crowdians-quiet@skills-dir`.
- `crowdians quiet install` installs the bundled version for the current user and clears the removal preference on success. Run it in a regular terminal **without sudo** if an agent cannot write to your Claude Code directory. A failure here does not block project setup.
- `claude plugin disable crowdians-quiet@skills-dir` turns Quiet off across upgrades. Use `claude plugin enable crowdians-quiet@skills-dir` to turn it back on.
- `crowdians quiet remove` removes the renderer, hooks and plugin manifest. It records your choice in `~/.claude/.crowdians-quiet/removed` and leaves a small `.crowdians-managed` marker in the plugin folder so CLI 0.1.2 also skips automatic installation. Claude Code's generated editor files and user additions can remain. Removing a single project's hook leaves the shared plugin alone.

### Installation and recovery

For an `outdated` managed copy or an interrupted update, a successful interactive command such as `crowdians list` refreshes the plugin. If another operation holds the profile lock, the command skips maintenance and a later command can retry. Hooks, agent sessions, JSON output and diagnostic commands never trigger that background refresh. You can also run `crowdians quiet install` directly.

If the status is `newer`, another CLI has installed or started installing a later Quiet version. Use that CLI or a newer one. For `unverified`, check the plugin manifest. Both states prevent replacing the existing files with an older or unknown build. If another installer restores a previously removed, recognized copy, the next automatic check restores your removal preference.

If a removal or a reinstall after removal is interrupted, automatic maintenance pauses. Run `crowdians quiet remove` to keep Quiet off or `crowdians quiet install` to finish installing it. For scripts, `crowdians quiet status --json` includes `operation` (`install` or `remove`) when interrupted and `autoInstall: false` when automatic installation is disabled.

If the status is `custom`, inspect the folder shown by `crowdians quiet status`. Installation and removal preserve unmanaged plugins and unexpected edits. If you want to switch to the bundled version, first move your custom plugin to a backup outside the skills directory. Then run `crowdians quiet install`.

Quiet requires real directories for the Claude Code configuration, `skills` and the plugin folders. It refuses symbolic links there and linked plugin files. For a linked configuration directory, set `CLAUDE_CONFIG_DIR` to its real absolute path for both the CLI and Claude Code.

### Trying the source version

To try the source version for one session without a global install, pass its absolute path.

```sh
claude --plugin-dir /absolute/path/to/apps/cli/claude-quiet
```

To compare an existing conversation, add `--continue`. To inspect the original calls, add `--verbose` or start without the plugin. Tested in Claude Code CLI 2.1.352 on macOS.

## What gets compacted

- The `crowdians-record` skill loading row, including when the skill receives arguments.
- A standalone `crowdians find --for-update` with one literal search argument. Its result is compacted only for a recognized JSON array of matches. Unexpected output and mixed-in warnings remain visible.
- A `crowdians save --quiet` with a literal title and a quoted here-document or a single literal argument piped from `printf '%s\n'`. An edit may include its draft ID, expected head and links. A reviewed new draft may include the returned `--distinct-from` value and links.
- A `crowdians notes save --quiet` with the same literal input forms, including supplements, corrections and note links with bare or quoted full IDs. Manual note commands, personal searches, deletion and pause controls remain visible.
- Matching result rows, including structured candidate, duplicate and deferred responses, and groups containing only these operations.

The renderer identifies command shapes. It cannot infer who requested a command. A hand-written command in a matching form is compacted too. Ordinary explicit saves without `--quiet`, submissions, permission prompts, errors, warnings, unrelated commands and mixed groups keep their usual display. Unrecognized shell syntax stays visible.

## Limits

The mod registers only `ui.render` handlers. It keeps the latest 256 matching tool IDs and operation kinds in memory to pair calls with their results. The original command and draft body remain in Claude Code's conversation history. The display can still show them during loading, in unrecognized forms, in detailed views or when the mod is unavailable. Do not use this for secret redaction.

Quiet does not change how the agent selects a draft, edits a previous decision, or handles a failed save.
