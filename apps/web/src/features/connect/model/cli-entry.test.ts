import { describe, expect, it } from "vitest";
import { CLI_ACCOUNT_SWITCHED, readCliEntry, storedCliEntry } from "./cli-entry";

const requestId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";

describe("CLI 승인 진입", () => {
  it("루프백 요청과 확인 코드를 구분하고 잘못된 요청 번호는 코드 입력으로 넘기지 않는다", () => {
    expect(readCliEntry("#request_id=" + requestId.toUpperCase(), null)).toEqual({ kind: "request", requestId });
    expect(readCliEntry("#request_id=../home", null)).toEqual({ kind: "request", requestId: "" });
    expect(readCliEntry("#user_code=abcd-2345", null)).toEqual({ kind: "code", code: "ABCD-2345" });
    expect(readCliEntry("#user_code=bad", null)).toEqual({ kind: "manual" });
    expect(readCliEntry("", null)).toEqual({ kind: "manual" });
  });

  it.each(["#request_id=" + requestId, "#user_code=ABCD-2345"])("로그인하고 돌아오면 보관한 요청을 이어서 쓴다 (%s)", fragment => {
    const entry = readCliEntry(fragment, null);
    expect(readCliEntry("", storedCliEntry(entry))).toEqual(entry);
  });

  it("새 코드 입력 링크는 같은 탭의 미완료 요청을 지운다", () => {
    for (const stored of ["request_id=" + requestId, "user_code=ABCD-2345", "entered_code=ABCD-2345", CLI_ACCOUNT_SWITCHED]) {
      const entry = readCliEntry("#device", stored);
      expect(entry).toEqual({ kind: "manual" });
      expect(storedCliEntry(entry)).toBeNull();
    }
  });

  it("새로 연 주소가 보관한 요청보다 우선한다", () => {
    expect(readCliEntry("#user_code=ABCD-2345", "request_id=" + requestId)).toEqual({ kind: "code", code: "ABCD-2345" });
    expect(readCliEntry("#user_code=ABCD-2345", CLI_ACCOUNT_SWITCHED)).toEqual({ kind: "code", code: "ABCD-2345" });
  });

  it("직접 입력했다는 정보는 같은 탭에서만 복원하고 링크에서는 무시한다", () => {
    const entry = { kind: "manual", code: "ABCD-2345" } as const;
    const stored = storedCliEntry(entry);
    expect(readCliEntry("", stored)).toEqual(entry);
    expect(readCliEntry("#" + stored, null)).toEqual({ kind: "manual" });
    expect(readCliEntry("#user_code=EFGH-6789", stored)).toEqual({ kind: "code", code: "EFGH-6789" });
    expect(storedCliEntry({ kind: "manual" })).toBeNull();
  });

  it("결과는 표시만 하고 보관하지 않으며 정해진 값만 받는다", () => {
    for (const result of ["success", "denied", "failed"] as const) {
      const entry = readCliEntry("#result=" + result, "request_id=" + requestId);
      expect(entry).toEqual({ kind: "result", result });
      expect(storedCliEntry(entry)).toBeNull();
    }
    expect(readCliEntry("#result=connected", null)).toEqual({ kind: "manual" });
  });

  it("계정을 전환한 뒤에는 이전 요청을 되살리지 않는다", () => {
    expect(readCliEntry("", CLI_ACCOUNT_SWITCHED)).toEqual({ kind: "switched" });
    expect(readCliEntry("#switched", null)).toEqual({ kind: "manual" });
  });
});
