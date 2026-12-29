// 저장소 안에서 검색을 열면 그 저장소를 기본 범위로 넘긴다. 그 밖에서는 전체 저장소를 찾는다.
export function searchHref(repositoryId?: string) {
  return repositoryId ? `/search?${new URLSearchParams({ repository_id: repositoryId })}` : "/search";
}
