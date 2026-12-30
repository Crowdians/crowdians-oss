"use client";

import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { captureVisit } from "@/features/analytics/visitor";

export function SetupCopy({ label, text }: { label: string; text: string }) {
  return <CopyBlock guide="ai" label={label} lines={[{ text, kind: "command" }]}
    onCopy={() => captureVisit("setup_prompt_copied")} />;
}
