// 모든 쿼리 키는 사용자 범위(userScope)로 시작해 계정 간 캐시 공유를 막는다.
export const queryKeys = {
  connections: (userScope: string) => [userScope, "connections"] as const,
  home: (userScope: string) => [userScope, "home"] as const,
  repositories: (userScope: string) => [userScope, "repositories"] as const,
  repository: (userScope: string, id: string) => [userScope, "repositories", id] as const,
  inbox: (userScope: string, repoId: string) => [userScope, "repositories", repoId, "inbox"] as const,
};
