// Publish only the local bridge. The HTTP server and credentials stay out of npm.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const { name, engines, dependencies, overrides } = read("./package.json");
const pkg = {
  name, version: "1.0.0", type: "module", engines, os: ["darwin", "linux"],
  description: "Configure Crowdians MCP to record local CLI drafts or connect to the hosted review inbox.",
  homepage: "https://crowdians.com/docs/mcp",
  license: "Apache-2.0", bin: { "crowdians-mcp": "mcp/setup.mjs" },
  dependencies, overrides,
};
const staging = mkdtempSync(join(tmpdir(), "crowdians-npm-"));
try {
  for (const [dir, names] of Object.entries({
    mcp: ["local.mjs", "setup.mjs", "server.json"],
    cli: ["api.mjs", "project.mjs"],
  })) {
    mkdirSync(join(staging, dir));
    for (const file of names)
      copyFileSync(new URL("../" + dir + "/" + file, import.meta.url), join(staging, dir, file));
  }
  copyFileSync(new URL("./LICENSE", import.meta.url), join(staging, "LICENSE"));
  copyFileSync(new URL("./LOCAL.md", import.meta.url), join(staging, "README.md"));
  writeFileSync(join(staging, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  execFileSync("npm", ["pack", "--ignore-scripts", "--pack-destination", process.cwd()], {
    cwd: staging, stdio: "inherit",
  });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
