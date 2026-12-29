import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPreference, subscribePreference, THEME_STORAGE_KEY, writePreference } from "./theme";

function denied(): never {
  throw new DOMException("Storage denied", "SecurityError");
}

beforeEach(() => {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage, sessionStorage: {} }));
  writePreference("system");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("저장 실패 시 현재 탭에 선택을 알리고 다음 저장이 성공하면 저장된 값을 따른다", () => {
  writePreference("light");
  const seen: string[] = [];
  const unsubscribe = subscribePreference(() => seen.push(readPreference()));
  vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(denied);
  writePreference("dark");
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  writePreference("system");
  expect(seen).toEqual(["dark", "system"]);
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  unsubscribe();
});

it("저장소 접근 자체가 차단되어도 현재 탭의 선택을 바꿀 수 있다", () => {
  Object.defineProperty(window, "localStorage", { get: denied });
  expect(readPreference()).toBe("system");
  writePreference("dark");
  expect(readPreference()).toBe("dark");
  writePreference("light");
  expect(readPreference()).toBe("light");
});

it("삭제 실패 시 시스템 모드를 유지하고 다른 탭의 테마 변경이나 전체 삭제만 반영한다", () => {
  writePreference("dark");
  const seen: string[] = [];
  const unsubscribe = subscribePreference(() => seen.push(readPreference()));
  const changed = (key: string | null, storageArea = window.localStorage) =>
    window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea }));
  vi.spyOn(window.localStorage, "removeItem").mockImplementationOnce(denied);
  writePreference("system");
  changed("other");
  changed(THEME_STORAGE_KEY, window.sessionStorage);
  expect(readPreference()).toBe("system");
  window.localStorage.setItem(THEME_STORAGE_KEY, "light");
  changed(THEME_STORAGE_KEY);
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  changed(null);
  unsubscribe();
  changed(THEME_STORAGE_KEY);
  writePreference("dark");
  expect(seen).toEqual(["system", "light", "system"]);
});
