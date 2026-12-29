import { copyText } from "@/lib/copy-text";
import { useEffect, useState } from "react";

/** 프롬프트를 복사하고, 브라우저가 막으면 직접 복사할 수 있도록 manual로 알린다. */
export function usePromptCopy() {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 1500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy(prompt: string) {
    const success = await copyText(prompt);
    setStatus(success ? "copied" : "manual");
    return success;
  }

  return { status, copy };
}
