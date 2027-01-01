import { expect, it } from "vitest";
import { projectDecisionsPrompt } from "@/features/guide/existing-project-prompts";
import { museSetupPrompt, pickleSetupPrompt } from "@/features/connect/model/mcp-apps";
import { setupPrompt } from "@/features/landing/setup/prompt";
import { promptParts } from "./prompt-parts";

const url = "https://mcp.example.org/mcp";
const codes = (text: string) => promptParts(text).filter(part => part.code).map(part => part.text);

it.each(["ko", "en"] as const)("marks commands without changing the prompt (%s)", locale => {
  const setup = setupPrompt(locale, "https://web.example.org");
  const muse = museSetupPrompt(url, locale);
  const pickle = pickleSetupPrompt(url, locale);
  for (const text of [setup, muse, pickle, projectDecisionsPrompt[locale]]) {
    expect(promptParts(text).map(part => part.text).join("")).toBe(text);
    expect(text).toContain("\n");
  }
  expect(codes(setup)).toEqual([
    `https://web.example.org/setup${locale === "ko" ? ".ko" : ""}.md`, "crowdians --version",
    ...(locale === "ko" ? ["crowdians init --agent <에이전트>", ".crowdians"] : [".crowdians", "crowdians init --agent <agent>"]),
    "crowdians quiet remove", "crowdians doctor --check-write --json", ".crowdians",
  ]);
  expect(codes(muse)).toEqual([url, "client_id", "crowdians-muse", "candidates:submit", "record_conversation"]);
  expect(codes(pickle)).toEqual(expect.arrayContaining([url, "client_id=crowdians-pickle", "resource=" + url, "scope=candidates:submit", "user_code"]));
  expect(codes(projectDecisionsPrompt[locale])).toEqual(["crowdians doctor --json", "--link <ID>", "--provider", "crowdians submit"]);
});
