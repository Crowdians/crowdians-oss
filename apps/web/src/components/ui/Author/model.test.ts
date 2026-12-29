import { mcpIdentity } from "@/lib/mcp-identity";
import { describe, expect, it } from "vitest";
import { translator } from "@/i18n/messages";
import { authorFilter, authorKey, authorLabel } from "./model";

describe("작성자 표시와 필터", () => {
  it("여러 작성자는 묶음에만 표시하고 개별 작성자 필터에서 제외한다", () => {
    expect(authorLabel("mixed", translator("ko"), null, "cli")).toBe("여러 작성자 (CLI)");
    expect(authorLabel("mixed", translator("en"))).toBe("Multiple authors");
    expect(authorFilter("mixed")).toBe("");
  });

  it("같은 unknown 응답도 앱 이름이 있는 경우만 MCP로 분류한다", () => {
    expect(authorKey("unknown", mcpIdentity(" Claude ", true, "claude"))).toBe("mcp");
    expect(authorKey("unknown", mcpIdentity("  "))).toBe("unknown");
    expect(authorKey(null, null)).toBe("unknown");
    expect(authorKey("claude-code")).toBe("claude-code");
  });

  it("텍스트에는 앱 이름을 번역하지 않고 연결 방식을 붙인다", () => {
    expect(authorLabel("unknown", translator("ko"), mcpIdentity(" Claude ", true, "claude"))).toBe("Claude (MCP)");
    expect(authorLabel(null, translator("en"), mcpIdentity("Claude", false, "claude"))).toBe("Claude (MCP · Unverified app)");
    expect(authorLabel("unknown", translator("en"), null)).toBe("Unknown");
  });

  it("링크 수정본 선택에서도 CLI 제출을 직접 작성으로 표시하지 않는다", () => {
    expect(authorLabel("human", translator("ko"), null, "cli")).toBe("사용자 (CLI)");
    expect(authorLabel("unknown", translator("ko"), null, "cli")).toBe("알 수 없음 (CLI)");
  });

  it("집계와 URL 필터에서 MCP 앱과 알 수 없음을 구분한다", () => {
    expect(authorLabel("mcp", translator("en"))).toBe("MCP apps");
    expect(authorLabel("mcp", translator("ko"))).toBe("MCP 앱");
    expect(authorFilter("mcp")).toBe("mcp");
    expect(authorFilter("unknown")).toBe("unknown");
    expect(authorFilter("Claude")).toBe("");
  });
});
