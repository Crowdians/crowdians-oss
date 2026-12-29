export type CommitView = { commitId: string; shortId: string; title: string | null; githubRepositoryUrl?: string };
export type CommitDto = { commit_id: string; short_id?: string; title?: string | null; github_repository_url?: string | null };
export const commitLimit = 20;

export function toCommit(c: CommitDto): CommitView {
  return { commitId: c.commit_id, shortId: c.short_id ?? c.commit_id.slice(0, 8), title: c.title ?? null,
    githubRepositoryUrl: c.github_repository_url ?? undefined };
}

export function commitPatch(commits?: CommitView[]) {
  if (commits === undefined) return {};
  return { commits: commits.map(({ commitId, title, githubRepositoryUrl }) => ({
    // 목록을 통째로 바꾸는 요청이라 제목을 빼면 저장된 제목이 지워진다.
    commit_id: commitId, ...(title && { title }), ...(githubRepositoryUrl && { github_repository_url: githubRepositoryUrl }),
  })) };
}

export function sameCommits(a: CommitView[], b: CommitView[]) {
  return a.length === b.length && a.every((c, i) =>
    c.commitId === b[i]?.commitId && c.githubRepositoryUrl === b[i]?.githubRepositoryUrl);
}

export function validRepository(url: string) {
  return /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(url)
    && !url.endsWith(".git") && !url.split("/").some((part) => part === "." || part === "..");
}

const validId = (id: string) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id);

export function commitUrl({ commitId, githubRepositoryUrl }: CommitView) {
  if (githubRepositoryUrl && validRepository(githubRepositoryUrl) && validId(commitId)) {
    return githubRepositoryUrl + "/commit/" + commitId;
  }
}

const commitAddress = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/(?:commit|pull\/\d+\/commits)\/([a-f0-9]+)(?:[/?#.].*)?$/i;

/** GitHub 커밋 주소나 전체 커밋 ID를 읽는다. 짧은 ID처럼 커밋을 확정할 수 없으면 undefined. */
export function parseCommit(text: string): CommitView | undefined {
  const [, name, sha] = commitAddress.exec(text.trim()) ?? [];
  const id = (sha ?? text.trim()).toLowerCase();
  const url = name && "https://github.com/" + name;
  if (!validId(id) || (url && !validRepository(url))) return;
  return toCommit({ commit_id: id, github_repository_url: url });
}

export function addError(commit: CommitView | undefined, linked: CommitView[]) {
  if (!commit) return "커밋 주소나 전체 커밋 ID(40자 또는 64자)를 입력해 주세요.";
  if (linked.some((c) => c.commitId === commit.commitId)) return "이미 연결한 커밋이에요.";
  if (linked.length >= commitLimit) return "커밋은 중복 없이 최대 20개까지 연결할 수 있어요.";
}
