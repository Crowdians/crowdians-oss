import "server-only";
import { cookies, headers } from "next/headers";
import { translator, type MessageKey } from "./messages";
import { resolveLocale } from "./locale";

export async function requestLocale() {
  return resolveLocale((await cookies()).get("locale")?.value, (await headers()).get("accept-language"));
}

export async function pageTitle(key: MessageKey) {
  return { title: translator(await requestLocale())(key) };
}
