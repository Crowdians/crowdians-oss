#!/usr/bin/env node
// Resolve the destination once at setup. A broken local installation is not
// permission to send future conversations to a remote server.
import { accessSync, constants, lstatSync, readFileSync, realpathSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { project } from "../cli/project.mjs";

function installedCli() {
  if (!process.env.PATH) throw new Error("Cannot check PATH.");
  for (const folder of process.env.PATH.split(delimiter)) {
    if (!isAbsolute(folder)) continue;
    const executable = join(folder, "crowdians");
    // A dangling launcher must stop setup, not select a remote destination.
    if (!lstatSync(executable, { throwIfNoEntry: false })) continue;
    accessSync(executable, constants.X_OK);
    const cli = realpathSync(executable);
    const pkg = JSON.parse(readFileSync(join(dirname(cli), "package.json"), "utf8"));
    if (pkg.name !== "@crowdians/cli" || join(dirname(cli), pkg.bin.crowdians) !== cli)
      throw new Error("Unexpected Crowdians executable.");
    return cli;
  }
}

function configuration() {
  const cli = installedCli();
  if (!cli) {
    if (project(false, true)) throw new Error("Existing local vault found but CLI is unavailable.");
    const manifest = JSON.parse(readFileSync(new URL("./server.json", import.meta.url), "utf8"));
    return { url: manifest.remotes[0].url };
  }
  const location = project(false);
  if (location.warning) throw new Error(location.warning);
  return {
    command: process.execPath,
    args: [fileURLToPath(new URL("./local.mjs", import.meta.url)), cli, location.root, location.file],
  };
}

try {
  const format = process.argv[2] ?? "--json";
  if (process.argv.length > 3 || !["--codex", "--json"].includes(format))
    throw new Error("Use --codex or --json.");
  const config = configuration();
  if (format === "--codex") {
    console.log("[mcp_servers.crowdians]");
    for (const [key, value] of Object.entries(config)) console.log(key + " = " + JSON.stringify(value));
  } else {
    console.log(JSON.stringify({ mcpServers: { crowdians: config } }, null, 2));
  }
} catch (error) {
  console.error("Setup stopped. Check the CLI and project setup.", error.message);
  process.exitCode = 1;
}
