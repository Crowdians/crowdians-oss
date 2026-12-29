import { describe, expect, it } from "vitest";
import { accountSetupPrompt, deviceCodePrompt, repositorySetupPrompt, setupPrompt } from "./prompt";

const origin = "https://web.example.org";
const repositoryId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
const guide = { ko: origin + "/setup.ko.md", en: origin + "/setup.md" };

describe("설치 프롬프트", () => {
  it.each(["ko", "en"] as const)("explains Quiet in the same Claude Code hook confirmation (%s)", locale => {
    for (const prompt of [setupPrompt(locale), accountSetupPrompt(locale), repositorySetupPrompt(locale, origin, repositoryId)]) {
      expect(prompt).toContain("Claude Code");
      expect(prompt).toContain("Quiet");
      expect(prompt).toContain(locale === "ko" ? "모든 프로젝트" : "all my projects");
      expect(prompt).toContain(locale === "ko" ? "다시 설치하지 마" : "leave it uninstalled");
      expect(prompt).toContain("0.1.2");
      expect(prompt).toContain(locale === "ko" ? "훅을 켜기 전에 CLI 0.1.3 이상에서 crowdians quiet remove" : "crowdians quiet remove once with CLI 0.1.3 or later before enabling hooks");
      expect(prompt).not.toContain("crowdians quiet install");
    }
  });

  it.each(["ko", "en"] as const)("starts locally and defers login and linking (%s)", locale => {
    for (const url of [origin, ""]) {
      const prompt = setupPrompt(locale, url);
      if (url) expect(prompt).toContain(guide[locale]);
      else expect(prompt).not.toMatch(/setup.*md/);
      expect(prompt).toContain("crowdians --version");
      expect(prompt).not.toMatch(/crowdians (login|whoami|link|submit)/);
      expect(prompt).toContain("crowdians init --agent");
      expect(prompt).toContain(locale === "ko" ? "로그인 없이" : "without signing in");
      expect(prompt).toContain(locale === "ko" ? "3~4줄" : "3-4 lines");
      expect(prompt).toContain("crowdians doctor --check-write --json");
      expect(prompt).toContain(".crowdians");
      expect(prompt).not.toMatch(/--repo|--code=|\{\d\}/);
      if (locale === "en") expect(prompt).not.toMatch(/[가-힣]/);
    }
  });

  it.each(["ko", "en"] as const)("keeps browser approval in the repository fallback (%s)", locale => {
    const prompt = repositorySetupPrompt(locale, "", repositoryId);
    expect(prompt).toContain(locale === "ko" ? "거절하거나 취소하면 멈춰" : "stop if I deny or cancel");
  });

  it.each(["ko", "en"] as const)("checks access before requesting a web login (%s)", locale => {
    for (const text of [accountSetupPrompt(locale, origin), repositorySetupPrompt(locale, origin, repositoryId)]) {
      expect(text).toContain("crowdians whoami");
      expect(text).toContain("crowdians link --list --json");
      expect(text.indexOf("crowdians login")).toBeGreaterThan(text.indexOf("crowdians whoami"));
      expect(text).toContain(locale === "ko" ? "다시 로그인하지 마" : "without signing in again");
      if (locale === "en") expect(text).not.toMatch(/[가-힣]/);
    }
  });

  it("저장소 화면에서는 로그인과 초기화에 같은 대상을 쓴다", () => {
    const prompt = repositorySetupPrompt("ko", origin, repositoryId);
    expect(prompt).toContain("crowdians login --repo " + repositoryId);
    expect(prompt).toContain("crowdians init --repo " + repositoryId);
  });

  it("코드 연결 프롬프트는 기존 대기를 끝내고 대상 저장소를 유지한다", () => {
    expect(deviceCodePrompt("ko")).toBe("브라우저 자동 인증이 되지 않아. 기존 인증 대기를 종료하고 crowdians login --device-code로 다시 연결해 줘. 인증 링크와 확인 코드를 알려줘.");
    expect(deviceCodePrompt("ko", repositoryId)).toContain("crowdians login --device-code --repo " + repositoryId + "로");
    expect(deviceCodePrompt("en")).toContain("crowdians login --device-code");
    expect(deviceCodePrompt("en")).not.toMatch(/[가-힣]/);
  });
});
