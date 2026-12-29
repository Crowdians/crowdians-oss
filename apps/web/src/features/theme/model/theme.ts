export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "crowdians-theme";
export const THEME_CHANGE_EVENT = "crowdians-theme-change";

// 저장에 실패한 선택은 현재 탭에서만 유지한다.
let unsavedPreference: ThemePreference | undefined;

export const isPreference = (value: unknown): value is ThemePreference => value === "system" || value === "light" || value === "dark";

export function readPreference(): ThemePreference {
  if (unsavedPreference !== undefined) return unsavedPreference;
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isPreference(value) ? value : "system";
  } catch {
    return "system"; // 저장소를 쓸 수 없는 환경(시크릿 모드 등)에서는 시스템 설정을 따른다.
  }
}

export function writePreference(preference: ThemePreference) {
  try {
    if (preference === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    unsavedPreference = undefined;
  } catch {
    unsavedPreference = preference;
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function subscribePreference(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      return;
    }
    unsavedPreference = undefined;
    onChange();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}

export const resolveTheme = (preference: ThemePreference, systemDark: boolean): ResolvedTheme => (preference === "system" ? (systemDark ? "dark" : "light") : preference);

// 첫 페인트 전에 <html data-theme>을 정해 라이트→다크로 번쩍이는 것을 막는다. 위 readPreference/resolveTheme와 같은 규칙이다.
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(!p&&document.documentElement.hasAttribute("data-landing"))p="dark";var d=window.matchMedia("(prefers-color-scheme: dark)").matches;var t=p==="light"||p==="dark"?p:(d?"dark":"light");document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
