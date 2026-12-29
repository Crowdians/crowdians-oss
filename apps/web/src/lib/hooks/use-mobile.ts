"use client";

import { useSyncExternalStore } from "react";

function mediaHook(media: string) {
  function subscribe(notify: () => void) {
    const query = window.matchMedia(media);
    query.addEventListener("change", notify);
    return () => query.removeEventListener("change", notify);
  }
  return function useMedia() {
    return useSyncExternalStore(subscribe, () => window.matchMedia(media).matches, () => false);
  };
}

export const useMobile = mediaHook("(max-width: 767px)");
export const useDocumentOverlay = mediaHook("(max-width: 1023px)");
