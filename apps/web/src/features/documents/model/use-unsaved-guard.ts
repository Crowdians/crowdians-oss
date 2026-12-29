"use client";

import { useLayoutEffect, useRef, useState } from "react";

type Pending = { href: string; replace?: boolean; beforeLeave?: () => void } | { delta: number };

const NAVIGATE = "crowdians:before-navigate";

// 생성 모달처럼 링크 클릭 없이 이동하는 경우에도 같은 미저장 확인을 거친다.
export function navigateWithGuard(href: string, push: (href: string) => void, beforeLeave?: () => void, replace = false) {
  if (window.dispatchEvent(new CustomEvent(NAVIGATE, { cancelable: true, detail: { href, beforeLeave, replace } }))) {
    beforeLeave?.();
    push(href);
  }
}

type TraverseEvent = Event & {
  navigationType: string;
  destination: { index: number; sameDocument: boolean };
};
type HistoryNavigation = EventTarget & { currentEntry: { index: number } | null };

export function useUnsavedGuard(dirty: boolean) {
  const [pending, setPending] = useState<Pending | null>(null);
  const replay = useRef(false);

  useLayoutEffect(() => {
    if (!dirty) return;
    const api = (window as Window & { navigation?: HistoryNavigation }).navigation;
    const navigation = api?.currentEntry && "onnavigate" in api ? api : null;
    const index = navigation?.currentEntry?.index;
    const original = location.href;
    const state = history.state;
    let restoring = 0;

    // 경로가 바뀌기 전에 이동을 보류한다. 확인 후 재생한 이동과 복원 이동은 그대로 통과시킨다.
    function onNavigate(event: Event) {
      const { navigationType, destination } = event as TraverseEvent;
      if (navigationType !== "traverse" || !event.cancelable || !destination.sameDocument) return;
      if (replay.current || restoring || index === undefined || destination.index < 0) return;
      const delta = destination.index - index;
      if (!delta) return;
      event.preventDefault();
      setPending({ delta });
    }

    function pushGuard() {
      history.pushState({ ...state, unsavedGuard: true }, "", original);
    }
    if (navigation) navigation.addEventListener("navigate", onNavigate, true);
    else if (!state?.unsavedGuard) pushGuard();

    // 취소할 수 없는 탐색은 popstate에서 복원한다.
    function onPop(event: PopStateEvent) {
      if (replay.current) {
        replay.current = false;
        return;
      }
      event.stopImmediatePropagation();
      const current = navigation?.currentEntry?.index;
      if (index !== undefined && current !== undefined) {
        if (index === current) {
          if (restoring) setPending({ delta: restoring });
          restoring = 0;
          return;
        }
        restoring = current - index;
        history.go(-restoring);
      } else {
        const href = location.pathname + location.search + location.hash;
        const back = location.href === original;
        pushGuard();
        // 원래 편집 항목과 보호용 항목을 함께 지나야 이전 화면에 도착한다.
        setPending(back ? { delta: -2 } : { href });
      }
    }
    window.addEventListener("popstate", onPop, true);
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPending({ href: url.pathname + url.search + url.hash });
    };
    const onRequest = (event: Event) => {
      event.preventDefault();
      setPending((event as CustomEvent<Pending>).detail);
    };
    window.addEventListener(NAVIGATE, onRequest);
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      navigation?.removeEventListener("navigate", onNavigate, true);
      window.removeEventListener("popstate", onPop, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(NAVIGATE, onRequest);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty]);

  return {
    confirming: pending !== null,
    clearPending: () => setPending(null),
    proceed(push: (href: string, replace?: boolean) => void, fallback: () => void) {
      setPending(null);
      if (!pending) return fallback();
      if ("href" in pending) {
        pending.beforeLeave?.();
        return push(pending.href, pending.replace);
      }
      replay.current = true;
      history.go(pending.delta);
    },
  };
}
