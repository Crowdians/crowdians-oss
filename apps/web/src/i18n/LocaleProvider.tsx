"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Locale } from "./locale";
import { translator } from "./messages";

const Context = createContext<{ locale: Locale; changeLocale: (value: Locale) => void } | null>(null);

export function LocaleProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [override, setOverride] = useState<{ base: Locale; value: Locale } | null>(null);
  const locale = override?.base === initial ? override.value : initial;
  const router = useRouter();
  function changeLocale(value: Locale) {
    if (value === locale) return;
    document.cookie = `locale=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    // 두 언어의 가이드는 같은 내부 경로를 쓰므로 클라이언트 이동으로는 서버가 그린 본문이 바뀌지 않는다.
    const guide = location.pathname.match(/^(?:\/(?:ko|en))?(\/docs(?:\/.*)?)$/);
    if (guide) {
      location.replace(`/${value}${guide[1]}${location.search}${location.hash}`);
      return;
    }
    document.documentElement.lang = value;
    setOverride({ base: initial, value });
    if (location.pathname === "/landing/ko" || location.pathname === "/landing/en") {
      router.replace(`/landing/${value}${location.search}${location.hash}`);
      return;
    }
    router.refresh();
  }
  return <Context.Provider value={{ locale, changeLocale }}>{children}</Context.Provider>;
}

export function useLocale() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing LocaleProvider");
  return { ...value, t: translator(value.locale) };
}
