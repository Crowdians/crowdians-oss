"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CreateDialog } from "./CreateDialog";

export type CreateTab = "repository" | "document";

const CreateContext = createContext<{ open: (tab: CreateTab) => void; active: boolean } | null>(null);

export function useCreateDialog() {
  const context = useContext(CreateContext);
  const router = useRouter();
  // CLI 승인 결과에서 연 설정은 작업 공간의 생성 모달을 사용할 수 없다.
  return context ?? {
    active: false,
    open: (tab: CreateTab) => router.push("/repositories?create=" + tab),
  };
}

export function CreateProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [request, setRequest] = useState<{ tab: CreateTab; path: string } | null>(null);
  const requested = pathname === "/repositories" ? params.get("create") : null;
  const legacy = requested === "repository" || requested === "document";
  const tab = legacy ? requested : request?.path === pathname ? request.tab : null;

  function close() {
    setRequest(null);
    if (legacy) {
      const url = new URL(window.location.href);
      url.searchParams.delete("create");
      window.history.replaceState(null, "", url);
    }
  }

  return (
    <CreateContext.Provider value={{ open: (tab) => setRequest({ tab, path: pathname }), active: !!tab }}>
      {children}
      {tab && <CreateDialog initialTab={tab} onClose={close} />}
    </CreateContext.Provider>
  );
}
