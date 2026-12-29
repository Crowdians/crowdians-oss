export type SortKey = "name" | "documents" | "pending" | "updated";
export type SortDirection = "asc" | "desc";
export type Sort = { key: SortKey; direction: SortDirection };

export const DEFAULT_SORT: Sort = { key: "updated", direction: "desc" };

// 이름은 오름차순, 나머지는 큰 값(많은 순·최근 순)부터 시작한다(API 기본값과 같다).
const firstDirection = (key: SortKey): SortDirection => (key === "name" ? "asc" : "desc");

export function nextSort(current: Sort, key: SortKey): Sort {
  return current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: firstDirection(key) };
}
