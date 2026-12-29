import { UserError, uuid } from "./api.mjs";

export function archiveBatch(state, id, items) {
  const history = state.history[id] ??= [];
  const known = new Set(history.map(item => item.id));
  history.push(...items.filter(item => !known.has(item.id)));
}

export function visibleItems(state, id) {
  if (state.deleted[id]) return [];
  const history = state.history[id] || [];
  const draft = state.drafts[id]?.revisions || [];
  return [...history.filter(item => !state.hidden[item.id]), ...draft];
}

export function editHead(state, id) {
  return state.drafts[id]?.revisions.at(-1)?.id ?? state.receipts[id]?.head_id;
}

export function syncIds(state) {
  // Cleanup leaves only a deletion marker. Older clients used true for restorable deletions.
  const deleted = Object.keys(state.deleted).filter(id => state.deleted[id] === "deleted" || state.deleted[id] === true);
  return new Set([...Object.keys(state.receipts), ...Object.keys(state.drafts), ...deleted]);
}

export function warnIfRemoteChanged(state, id, localHead) {
  const receipt = state.receipts[id];
  if (state.deleted[id] || state.drafts[id] || !receipt || receipt.head_id === localHead) return;
  const action = receipt.state === "pending"
    ? "Review the pending edit on the web"
    : `Check the latest text with crowdians read ${id} or on the web`;
  console.error(`Local history for ${id} does not include the latest revision. ${action} before editing.`);
  return { remote_changed: true, local_head_id: localHead ?? null, remote_head_id: receipt.head_id };
}

export function checkSubmissionBase(state, id, status) {
  if (state.deleted[id]) throw new UserError("Deleted documents cannot be submitted.");
  const first = state.drafts[id]?.revisions[0];
  if (status === "discarded" && first && first.parent_id !== state.receipts[id].head_id) {
    throw new UserError("The edit this draft is based on was discarded on the web. Your local draft was kept. " +
      `Copy your changes from crowdians show ${id} before running crowdians discard ${id}, then save against the latest version.`);
  }
}

export async function synchronize(state, id, remote) {
  const draft = state.drafts[id];
  const receipt = state.receipts[id];
  // A discarded new candidate is permanent. A deleted document can be restored.
  if (state.deleted[id] === "discarded") return "discarded";
  if (!receipt && !draft?.batchSize && !state.deleted[id]) return "local";
  const status = await remote.status(id);
  if (status.document_id !== id) throw new UserError("The server returned a different document during sync.");
  if (status.state === "deleted") {
    state.deleted[id] = status.reason === "discarded" ? "discarded" : "deleted";
    return state.deleted[id];
  }
  if (status.state === "missing" && state.deleted[id]) return "deleted";
  if (status.state === "missing" && !receipt) return "local";
  if (!["pending", "registered", "discarded"].includes(status.state))
    throw new UserError("Could not verify the document status on the server.");
  const head = uuid(status.head_id);
  delete state.deleted[id];
  // Recover a lost receipt without replaying a submission that has already been registered.
  if (draft?.batchSize && draft.revisions[draft.batchSize - 1].id === head) {
    archiveBatch(state, id, draft.revisions.splice(0, draft.batchSize));
    delete draft.batchSize;
    if (!draft.revisions.length) delete state.drafts[id];
  }
  if (status.state === "discarded" && receipt?.head_id !== head) {
    // Only submitted revisions were discarded. Later local edits still belong to the user.
    const history = state.history[id] || [];
    const bases = new Set([head, receipt?.registered_head_id].filter(Boolean));
    const base = history.findLastIndex(item => bases.has(item.id));
    // A web-only base has no local entry. Its first child identifies the discarded branch.
    const start = base >= 0 ? base + 1 : history.findIndex(item => bases.has(item.parent_id));
    if (start >= 0) {
      for (const item of history.slice(start)) state.hidden[item.id] = true;
    }
  }
  state.receipts[id] = {
    candidate_id: id, head_id: head, registered_head_id: status.registered_head_id,
    state: status.state === "discarded" ? "registered" : status.state,
  };
  return status.state;
}

export function cleanup(state, id, confirmed) {
  if (!state.deleted[id]) throw new UserError("You can only clean up documents deleted on the web.");
  const affected = [...new Set([...Object.keys(state.history), ...Object.keys(state.drafts)])]
    .filter(other => other !== id && [...(state.history[other] || []), ...(state.drafts[other]?.revisions || [])]
      .some(item => item.links.some(link => link.target_document_id === id)));
  if (!confirmed) return {
    id, affected, warning: "Removing this document's history and index will make its contents unavailable locally, including through links. Run crowdians cleanup <ID> --confirm to proceed.",
  };
  for (const item of state.history[id] || []) delete state.hidden[item.id];
  delete state.history[id];
  delete state.drafts[id];
  delete state.receipts[id];
  return { cleaned: id, affected };
}
