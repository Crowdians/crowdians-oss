export type Locale = "ko" | "en";

export function resolveLocale(cookie: string | undefined, header: string | null): Locale {
  if (cookie === "ko" || cookie === "en") return cookie;
  const candidates = (header ?? "").toLowerCase().split(",").map((part) => {
    const [tag, weight] = part.trim().split(/\s*;\s*q=/);
    return { code: tag?.split("-")[0], weight: Number(weight ?? 1) };
  }).filter(({ weight }) => weight > 0 && weight <= 1).sort((a, b) => b.weight - a.weight);
  for (const { code } of candidates) if (code === "ko" || code === "en") return code;
  return "ko";
}
