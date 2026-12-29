import { randomUUID } from "node:crypto";
import { checkContent, checkPayloadReferences, submission, UserError } from "./api.mjs";
import { archiveBatch } from "./sync.mjs";

export function saveOptions(values, resolve, id, deleted) {
  let expected, distinct;
  const links = new Set();
  for (let i = 0; i < values.length; i += 2) {
    const value = values[i + 1];
    if (!value) throw new UserError("This option requires an ID.");
    if (values[i] === "--expected-head" && !expected) expected = value;
    else if (values[i] === "--distinct-from" && !distinct && /^[a-f0-9]{20}$/.test(value)) distinct = value;
    else if (values[i] === "--link") {
      const target = resolve(value);
      if (target === id || deleted[target]) throw new UserError("A draft cannot link to itself or to a deleted document.");
      links.add(target);
    } else throw new UserError("Check the options for crowdians save.");
  }
  if (links.size > 100) throw new UserError("You can include up to 100 links.");
  return { expected, distinct, links: [...links].map(target_document_id => ({ target_document_id })) };
}

const withoutCommitTitles = entry => ({
  ...entry,
  revisions: entry.revisions.map(item => ({ ...item, commits: item.commits.map(({ title, ...commit }) => commit) })),
});

export function prepareBundle(state, ids, attachCommit) {
  if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length)
    throw new UserError("Select 1 to 10 distinct unsent drafts.");
  const candidates = ids.map(id => {
    const draft = state.drafts[id];
    if (!draft || state.deleted[id]) throw new UserError("Only unsent drafts can be submitted together.");
    if (draft.batchSize) throw new UserError("Finish the single-draft submission first.");
    if (draft.revisions.length > 100) throw new UserError("A batch can include up to 100 revisions per draft.");
    for (const item of draft.revisions) {
      // Older CLIs could save content that cannot be sent by this version.
      checkContent(item.title, item.markdown);
      for (const { target_document_id: target } of item.links) {
        if (state.deleted[target]) throw new UserError("Check the links to deleted documents.");
        if (state.drafts[target] && !ids.includes(target) && !state.receipts[target]?.registered_head_id)
          throw new UserError("Include the linked unsent drafts in this submission.");
      }
    }
    attachCommit(draft);
    return submission(id, draft.revisions, draft.agent);
  });
  const body = { submission_id: randomUUID(), candidates };
  let payload = JSON.stringify(body);
  // Every revision repeats its commits. Optional subjects must not block a batch that fits without them.
  if (Buffer.byteLength(payload) > 65536) {
    body.candidates = candidates.map(withoutCommitTitles);
    payload = JSON.stringify(body);
    if (Buffer.byteLength(payload) > 65536)
      throw new UserError("This batch exceeds 64 KiB. Submit the drafts in smaller batches.");
  }
  // Check the final metadata before sendBundle freezes the batch for retry.
  checkPayloadReferences(payload);
  return body;
}

export async function sendBundle(state, body, remote, save, persist = save) {
  // Persist the exact payload before I/O so retries cannot change the request.
  state.bundle = body;
  save();
  let receipt;
  try {
    receipt = await remote.submitCLI(body);
  } catch (error) {
    if (error.rejected) {
      delete state.bundle;
      persist();
      throw error;
    }
    throw new UserError("Could not confirm the submission. Run crowdians submit --retry to retry the same batch.");
  }
  for (const entry of body.candidates) {
    const id = entry.document_id;
    const draft = state.drafts[id];
    archiveBatch(state, id, draft.revisions.splice(0, entry.revisions.length));
    if (!draft.revisions.length) delete state.drafts[id];
    else console.error("Newer edits remain unsent for draft %s.", id);
    state.receipts[id] = {
      candidate_id: id, head_id: entry.head_id, state: receipt.state,
      submission_id: receipt.submission_id, registered_head_id: state.receipts[id]?.registered_head_id,
    };
  }
  delete state.bundle;
  persist();
  return receipt;
}
