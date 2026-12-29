"use client";

import { useMobile } from "@/lib/hooks/use-mobile";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Slots = { desktop: HTMLDivElement | null; mobile: HTMLDivElement | null };

const Slot = createContext<Slots>({ desktop: null, mobile: null });
const Register = createContext<((mobile: boolean, element: HTMLDivElement | null) => void) | null>(null);

// 데스크톱과 모바일 헤더가 교체되어도 문서 편집 상태와 도구 슬롯을 유지한다.
export function DocumentToolsProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Slots>({ desktop: null, mobile: null });
  const register = useCallback((mobile: boolean, element: HTMLDivElement | null) => {
    setSlots((prev) => {
      const key = mobile ? "mobile" : "desktop";
      return prev[key] === element ? prev : { ...prev, [key]: element };
    });
  }, []);
  return <Register.Provider value={register}><Slot.Provider value={slots}>{children}</Slot.Provider></Register.Provider>;
}

export function DocumentToolsSlot({ mobile = false }: { mobile?: boolean }) {
  const register = useContext(Register);
  const ref = useCallback((element: HTMLDivElement | null) => {
    register?.(mobile, element);
  }, [register, mobile]);
  return <div ref={ref} id={mobile ? "mobile-note-tools" : "note-tools"} />;
}

export function useDocumentTools() {
  const slots = useContext(Slot);
  return useMobile() ? slots.mobile : slots.desktop;
}
