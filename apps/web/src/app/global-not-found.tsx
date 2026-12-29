import "@/styles/globals.scss";
import { requestLocale } from "@/i18n/server";
import NotFound from "./not-found";

export default async function GlobalNotFound() {
  return (
    <html lang={await requestLocale()}>
      <body><NotFound /></body>
    </html>
  );
}
