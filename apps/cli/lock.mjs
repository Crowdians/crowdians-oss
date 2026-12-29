import {
  mkdirSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { UserError } from "./api.mjs";

// Publish a populated directory atomically. A contender can only remove the
// exact dead owner's marker, never a later owner's populated directory.
function removeOwner(dir, owner) {
  unlinkSync(join(dir, owner));
  try {
    rmdirSync(dir);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) throw error;
  }
}

function recover(dir) {
  try {
    const entries = readdirSync(dir);
    if (entries.length !== 1) return;
    const [owner] = entries;
    const match = /^([1-9]\d*)-[a-f0-9-]{36}$/.exec(owner);
    if (!match) return;
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if (error.code === "ESRCH") {
        removeOwner(dir, owner);
        return true;
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function claim(temp, lock) {
  try {
    renameSync(temp, lock);
    return true;
  } catch (error) {
    if (error.code === "ENOTDIR")
      throw new UserError("Found a lock file from an older version. Check for running CLI processes. " + lock);
    if (!["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
    return false;
  }
}

async function requestLock(dir, attempts) {
  const lock = join(dir, "lock");
  const owner = process.pid + "-" + randomUUID();
  const temp = join(dir, "." + owner);
  mkdirSync(temp, { mode: 0o700 });
  writeFileSync(join(temp, owner), "", { flag: "wx", mode: 0o600 });
  let acquired = false;
  try {
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (claim(temp, lock) || (recover(lock) && claim(temp, lock))) {
        acquired = true;
        return () => removeOwner(lock, owner);
      }
      if (attempt + 1 < attempts) await sleep(Math.min(100, 10 + attempt * 10) + Math.random() * 10);
    }
    return null;
  } finally {
    if (!acquired) removeOwner(temp, owner);
  }
}

// Recover a dead owner immediately, but never queue optional work behind a live one.
export const tryAcquireLock = dir => requestLock(dir, 1);

export async function acquireLock(dir, attempts = 30) {
  const release = await requestLock(dir, attempts);
  if (release) return release;
  throw new UserError("Another operation is in progress. " + join(dir, "lock"));
}
