const next = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (url.endsWith("/cli/me"))
    return Response.json({ user_id: process.env.OWNER || process.env.REPO, repository_id: process.env.REPO });
  if (process.env.SECOND_REPO && url.endsWith("/client/repositories"))
    return Response.json({ items: [{ id: process.env.REPO, name: "first" }], next_cursor: process.env.REPO });
  if (process.env.SECOND_REPO && url.endsWith("/client/repositories?cursor=" + process.env.REPO))
    return Response.json({ items: [{ id: process.env.SECOND_REPO, name: "second" }] });
  if (url.endsWith("/client/repositories"))
    return Response.json({ items: [{ id: process.env.REPO, name: "project" }] });
  if (url.includes("/search?") && new URL(url).searchParams.get("q") === "empty") return Response.json({ items: [], next_cursor: null });
  if (url.includes("/search?")) return Response.json({ query: new URL(url).searchParams.get("q") });
  if (url.endsWith("/submissions") && process.env.EXPECT_COMMIT !== undefined) {
    const body = JSON.parse(options.body);
    const ids = body.revisions.at(-1).commits.map(entry => entry.commit_id);
    if (ids.join(",") !== process.env.EXPECT_COMMIT) throw new Error("Unexpected commits");
    const titles = body.revisions.at(-1).commits.map(entry => entry.title);
    if (process.env.EXPECT_TITLES && titles.join(",") !== process.env.EXPECT_TITLES) throw new Error("Unexpected titles");
    return Response.json({ candidate_id: body.document_id, head_id: body.head_id, state: "pending" });
  }
  return next(url, options);
};
