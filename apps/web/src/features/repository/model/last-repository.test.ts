import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import {
  lastRepositoryKey, readLastRepository, repositoryDestination,
  repositoryUnavailable, setLastRepository,
} from "./last-repository";

describe("레일 저장소 바로 열기", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("저장소가 없거나 방문 기록이 없으면 전체 목록을 연다", () => {
    expect(repositoryDestination(null)).toBe("/repositories");
  });

  it("마지막 저장소의 문서 목록을 연다", () => {
    expect(repositoryDestination("repo-1")).toBe("/repositories/repo-1?panel=documents");
  });

  it.each([403, 404])("%i 응답은 기록을 지우고 전체 목록으로 이동한다", (status) => {
    const error = new AppError(status, "unavailable", "");
    expect(repositoryUnavailable(error)).toBe(true);
    expect(repositoryDestination("repo-1", error)).toBe("/repositories");
  });

  it("일시적인 요청 실패는 목록으로 이동하되 방문 기록을 유지한다", () => {
    const error = new AppError(500, "internal_error", "");
    expect(repositoryUnavailable(error)).toBe(false);
    expect(repositoryDestination("repo-1", error)).toBe("/repositories");
  });

  it("사용자별로 마지막 방문만 저장하고 해당 사용자의 기록만 삭제한다", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, id: string) => values.set(key, id),
      removeItem: (key: string) => values.delete(key),
    });
    setLastRepository("a", "first");
    setLastRepository("b", "second");
    setLastRepository("a", "third");
    expect(readLastRepository("a")).toBe("third");
    setLastRepository("a", null);
    expect(values.has(lastRepositoryKey("a"))).toBe(false);
    expect(readLastRepository("b")).toBe("second");
  });

  it("저장소 ID로 쓸 수 없는 값은 이동 경로에 포함하지 않는다", () => {
    vi.stubGlobal("localStorage", { getItem: () => "../other" });
    expect(readLastRepository("a")).toBeNull();
  });

  it("브라우저가 저장을 차단해도 전체 목록을 열 수 있다", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(repositoryDestination(readLastRepository("a"))).toBe("/repositories");
  });
});
