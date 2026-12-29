import "server-only";
import { randomBytes } from "node:crypto";
import { userAgent, type NextRequest, type NextResponse } from "next/server";
import { resolveLocale } from "@/i18n/locale";
import { IDLE_COOKIE } from "@/lib/session-idle";
import { serverConfig } from "./config";
import { REFRESH_COOKIE_PATH } from "./session-cookies";

const DEVICE = "crowdiansBrowser";

// This marker recognizes a browser. It conveys no session or login authority.
export function loginDevice(request: NextRequest) {
  const previous = request.cookies.get(DEVICE)?.value ?? "";
  const marker = /^[a-zA-Z0-9_-]{43}$/.test(previous) ? previous : randomBytes(32).toString("base64url");
  const { browser, os } = userAgent(request);
  const browserName = (browser.name ?? "").replace(/^Mobile /, "").replace(/ Mobile$/, "");
  const platform = os.name === "Mac OS" ? "macOS" : os.name === "Chromium OS" ? "ChromeOS" : os.name ?? "";
  return {
    headers: {
      "X-Web-Device": marker,
      "X-Web-Browser": ["Chrome", "Edge", "Safari", "Firefox", "Opera", "Samsung Internet"].includes(browserName) ? browserName : "",
      "X-Web-Platform": ["Windows", "macOS", "iOS", "Android", "Linux", "ChromeOS"].includes(platform) ? platform : "",
      "X-Web-Locale": resolveLocale(request.cookies.get("locale")?.value, request.headers.get("accept-language")),
    },
    remember(response: NextResponse) {
      if (request.cookies.has(IDLE_COOKIE)) response.cookies.delete(IDLE_COOKIE);
      response.cookies.set(DEVICE, marker, {
        path: REFRESH_COOKIE_PATH, secure: serverConfig().secureCookies, httpOnly: true,
        sameSite: "lax", maxAge: 90 * 24 * 60 * 60,
      });
    },
  };
}
