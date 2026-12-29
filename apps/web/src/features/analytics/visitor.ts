import { browserClient } from "@/lib/http/client";
import { readChoice, removalPending, VISITOR } from "./consent";
import { noticeReady } from "./notice";
import { freeToolSource } from "./visit-source";

let firstPage: Document | undefined;

export function isGuide(path: string) {
  return /^\/(?:(?:en|ko)\/)?docs(?:\/|$)/.test(path);
}

export function guestPage(path: string) {
  return path === "/" || path === "/landing/ko" || path === "/landing/en" || isGuide(path);
}

function browserSession() {
  return document.cookie.split(";").map(part => part.trim()).find(part => part.startsWith("csrfToken="));
}

let rejected: string | undefined;

export function hasSession() {
  const session = browserSession();
  return session !== undefined && session !== rejected;
}

export async function confirmGuest() {
  const session = browserSession();
  if (!session || session === rejected) return true;
  try {
    const { headers } = await browserClient.head("/analytics");
    if (headers["x-session-rejected"] !== "1" || session !== browserSession()) return false;
    rejected = session;
    return true;
  } catch { return false; }
}

type VisitEvent = "landing_viewed" | "setup_prompt_copied" | "guide_viewed";

function visitSource(event: VisitEvent) {
  if (firstPage === document) return "internal";
  // Links from the tools deliberately suppress the browser referrer.
  if (event === "landing_viewed" && !isGuide(location.pathname)) {
    const tool = freeToolSource(location.search);
    if (tool) return tool;
  }
  if (!document.referrer) return "direct";
  return new URL(document.referrer).origin === location.origin ? "internal" : "external";
}

export function captureVisit(event: VisitEvent) {
  if (!noticeReady || readChoice() !== "accepted" || hasSession() || !guestPage(location.pathname)) return;
  try {
    if (removalPending()) return;
    const id = localStorage.getItem(VISITOR) || crypto.randomUUID();
    localStorage.setItem(VISITOR, id);
    const source = visitSource(event);
    if (event !== "setup_prompt_copied") firstPage = document;
    void browserClient.post("/analytics", { event, id, source }).catch(() => {});
  } catch { /* No persistent identifier when browser storage is blocked. */ }
}
