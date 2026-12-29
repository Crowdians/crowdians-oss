import { createInterface } from "node:readline/promises";
import { UserError } from "./api.mjs";
import { clean, commitText, draftCount } from "./output.mjs";

export async function confirmSubmission(repository, drafts, stdin = process.stdin, output = process.stderr, stdout = process.stdout) {
  if (!stdin.isTTY || !output.isTTY || !stdout.isTTY)
    throw new UserError("Review the drafts and repository, then pass --yes to submit non-interactively.");
  output.write(`Repository · ${repository} · ${draftCount(drafts.length)}\n`);
  for (const draft of drafts) {
    for (const item of draft.revisions) {
      output.write("\n" + clean(item.title) + "\n" + item.markdown.split("\n").map(clean).join("\n") + "\n");
      for (const link of item.links) output.write("Linked document · " + clean(link.target_document_id) + "\n");
      for (const entry of item.commits) output.write("Commit · " + commitText(entry) + "\n");
    }
  }
  const prompt = createInterface({ input: stdin, output });
  try {
    const reply = await prompt.question("\nSubmit for review? [y/N] ");
    if (!/^y(es)?$/i.test(reply.trim())) throw new UserError("Submission canceled.");
  } finally {
    prompt.close();
  }
}
