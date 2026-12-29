import { expect, it } from "vitest";
import { cliOutcome } from "./cli-outcome";

const request = { kind: "request", requestId: "3cd3df50-5d80-4868-b51c-fb63035ba35b" } as const;
const code = { kind: "code", code: "ABCD-2345" } as const;

it("코드 방식의 승인은 인증 완료가 아니라 승인으로만 표시한다", () => {
  for (const entry of [code, { kind: "manual" } as const]) {
    expect(cliOutcome({ entry, decision: "approve" })).toBe("approved");
    expect(cliOutcome({ entry, decision: "deny" })).toBe("denied");
  }
});

it("저장소를 연결할 수 없는 계정과 없는 요청을 구분한다", () => {
  for (const entry of [request, code]) {
    expect(cliOutcome({ entry, lookupError: "target_repository_unavailable" })).toBe("targetUnavailable");
    expect(cliOutcome({ entry })).toBeUndefined();
  }
  expect(cliOutcome({ entry: request, lookupError: "not_found" })).toBe("notFound");
});
