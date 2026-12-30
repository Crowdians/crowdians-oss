import { createInterface, emitKeypressEvents } from "node:readline";
import { PassThrough } from "node:stream";
import { UserError } from "./api.mjs";
import { cell } from "./output.mjs";

const cancelled = () => new UserError("Selection canceled.");
const terminal = () => ({ input: process.stdin, output: process.stderr });
const KEY_GRACE_MS = 50;

function canUseKeys({ input, output }) {
  if (!input.isTTY || !output.isTTY) throw new UserError("Run this command in an interactive terminal.");
  return typeof input.setRawMode === "function";
}

// Keep readline's persistent key decoder off stdin between prompts.
async function readKeys({ input, output }, render, handle) {
  const keys = new PassThrough();
  const { promise, resolve, reject } = Promise.withResolvers();
  let acceptAfter;
  const cancel = () => {
    keys.off("keypress", onKey);
    reject(cancelled());
  };
  function onKey(_, key) {
    try {
      if (key.name === "escape" || (key.ctrl && key.name === "c")) return cancel();
      if (performance.now() < acceptAfter) return;
      const result = handle(key.name);
      if (result !== undefined) {
        // A single input chunk can contain more keys after Enter.
        keys.off("keypress", onKey);
        resolve(result);
      }
    } catch (error) {
      keys.off("keypress", onKey);
      reject(error);
    }
  }

  try {
    input.setRawMode(true);
    output.write("\x1b[?25l");
    emitKeypressEvents(keys);
    keys.on("keypress", onKey);
    input.once("error", reject);
    input.once("end", cancel);
    input.once("close", cancel);
    output.once("error", reject);
    process.once("SIGINT", cancel);
    render();
    // Ignore input queued while the previous step was waiting for the browser.
    acceptAfter = performance.now() + KEY_GRACE_MS;
    input.pipe(keys);
    return await promise;
  } finally {
    input.unpipe(keys);
    input.pause();
    keys.off("keypress", onKey);
    keys.destroy();
    input.off("error", reject);
    input.off("end", cancel);
    input.off("close", cancel);
    output.off("error", reject);
    process.off("SIGINT", cancel);
    try {
      input.setRawMode(false);
    } finally {
      output.write("\x1b[?25h\n");
    }
  }
}

// Use cooked input when the terminal cannot switch to raw mode.
export async function withQuestions(run, io = terminal()) {
  const { input, output } = io;
  const reader = createInterface({ input, output, terminal: canUseKeys(io) });
  const cancel = () => reader.close();
  reader.on("SIGINT", cancel);
  reader.once("error", cancel);
  output.once("error", cancel);
  process.once("SIGINT", cancel);
  try {
    return await run(message => new Promise((resolve, reject) => {
      const closed = () => reject(cancelled());
      reader.once("close", closed);
      reader.question(message, answer => {
        reader.off("close", closed);
        if (answer.includes("\x1b")) return closed();
        resolve(answer.trim());
      });
    }));
  } finally {
    process.off("SIGINT", cancel);
    reader.off("SIGINT", cancel);
    reader.off("error", cancel);
    output.off("error", cancel);
    reader.close();
  }
}

export async function confirm(message, defaultYes = true, io = terminal(), { bold = false } = {}) {
  const suffix = defaultYes ? " [Y/n]" : " [y/N]";
  const color = bold && !("NO_COLOR" in process.env) && io.output.isTTY;
  const lines = message.split("\n");
  const last = lines.pop() + suffix;
  const question = [...lines, color ? `\x1b[1m${last}\x1b[0m` : last].join("\n") + " ";
  if (!canUseKeys(io)) return withQuestions(async ask => {
    while (true) {
      const answer = await ask(question);
      if (!answer) return defaultYes;
      if (/^(y(es)?|no?)$/i.test(answer)) return /^y/i.test(answer);
    }
  }, io);
  return readKeys(io, () => io.output.write(question), name => {
    if (name === "return" || name === "enter") return defaultYes;
    if (name === "y" || name === "n") {
      io.output.write(name);
      return name === "y";
    }
  });
}

async function select(message, choices, selected, io) {
  if (!choices.length) throw new UserError("No options available.");
  const { output } = io;
  const mark = index => selected ? (selected.has(index) ? "[x] " : "[ ] ") : "";
  function toggle(index) {
    if (!selected.delete(index)) selected.add(index);
  }
  if (!canUseKeys(io)) return withQuestions(async ask => {
    output.write(message + "\n");
    while (true) {
      choices.forEach((label, i) => output.write(`${i + 1}. ${mark(i)}${label}\n`));
      const reply = await ask(selected ? "Numbers to toggle (e.g. 1,3) · Enter to confirm: " : "Choose a number: ");
      if (selected && !reply) return selected;
      const numbers = reply.split(",").map(part => part.trim());
      if ((selected || numbers.length === 1) &&
          numbers.every(n => /^[1-9]\d*$/.test(n) && Number(n) <= choices.length)) {
        if (!selected) return Number(reply) - 1;
        for (const n of new Set(numbers)) toggle(Number(n) - 1);
      } else output.write("Enter a number from the list.\n");
    }
  }, io);

  let cursor = 0;
  const count = Math.min(choices.length, Math.max(1, (output.rows || 24) - 4));
  const hint = selected ? "↑↓ move · Space toggle · Enter confirm" : "↑↓ move · Enter select";
  output.write(`${message}\n${hint}\n\n`);
  function render() {
    const start = Math.max(0, Math.min(cursor - Math.floor(count / 2), choices.length - count));
    const lines = choices.slice(start, start + count).map((label, i) => {
      const index = start + i;
      const prefix = (index === cursor ? "❯ " : "  ") + mark(index);
      return prefix + cell(label, Math.max(1, (output.columns || 80) - prefix.length - 2)).trimEnd();
    });
    output.write(lines.join("\n"));
  }
  return readKeys(io, render, name => {
    if (name === "return" || name === "enter") return selected ?? cursor;
    if (name === "up" || name === "k") cursor = (cursor + choices.length - 1) % choices.length;
    else if (name === "down" || name === "j") cursor = (cursor + 1) % choices.length;
    else if (selected && name === "space") toggle(cursor);
    else return;
    output.write("\r" + (count > 1 ? `\x1b[${count - 1}A` : "") + "\x1b[0J");
    render();
  });
}

export function selectOne(message, choices, io = terminal()) {
  return select(message, choices, null, io);
}

export function selectMany(message, choices, initial = [], io = terminal()) {
  return select(message, choices, new Set(initial), io);
}
