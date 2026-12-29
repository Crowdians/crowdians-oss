"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { readPreference, resolveTheme, subscribePreference, writePreference, type ResolvedTheme, type ThemePreference } from "./model/theme";

type ThemeContextValue = { preference: ThemePreference; resolved: ResolvedTheme; setPreference: (preference: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeSystem(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// 저장된 선택(없으면 시스템)과 시스템 설정을 합쳐 <html data-theme>을 맞춘다. 서버 렌더에서는 시스템(라이트)로 가정하고, 초기 값은 head 스크립트가 먼저 정한다.
export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useSyncExternalStore(subscribePreference, readPreference, () => "system" as ThemePreference);
  const systemDark = useSyncExternalStore(subscribeSystem, () => window.matchMedia(DARK_QUERY).matches, () => false);
  const resolved = resolveTheme(preference, systemDark);

  useEffect(() => { document.documentElement.setAttribute("data-theme", resolved); }, [resolved]);

  const value = useMemo<ThemeContextValue>(() => ({ preference, resolved, setPreference: writePreference }), [preference, resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
