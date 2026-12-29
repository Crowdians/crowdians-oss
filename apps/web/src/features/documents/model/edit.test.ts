import { describe, expect, it } from "vitest";
import { messages } from "@/constants/messages";
import en from "@/i18n/en.json";
import { AppError } from "@/lib/http/app-error";
import { buildEdit, describeSaveError, hasTextChanges } from "./edit";

const withMarkdown = (markdown: string) => ({ title: "제목", markdown });

describe("문서 제목과 본문의 변경 판정", () => {
  it("제목은 앞뒤 공백만 무시한다", () => {
    const base = { title: "문서 제목", markdown: "본문" };
    expect(hasTextChanges({ ...base, title: "  문서 제목\t" }, base)).toBe(false);
    expect(hasTextChanges({ ...base, title: "문서  제목" }, base)).toBe(true);
  });

  it("본문 첫 줄의 네 칸 들여쓰기를 추가하거나 제거하면 변경으로 감지한다", () => {
    const plain = withMarkdown("code");
    const indented = withMarkdown("    code");
    expect(hasTextChanges(indented, plain)).toBe(true);
    expect(hasTextChanges(plain, indented)).toBe(true);
  });

  it.each([
    ["본문", "\n본문 \n\n"],
    ["    code", "  \r\n    code  \n\n"],
    ["첫 줄\n  둘째 줄", "첫 줄  \r\n  둘째 줄\t\r\n"],
    ["첫 줄\n\n끝", "첫 줄\t\n  \n끝"],
    ["", "  \r\n\t"],
  ])("본문 앞뒤 빈 줄, 줄 끝 공백과 개행 형식만 바뀌면 무시한다 (%j)", (base, draft) => {
    expect(hasTextChanges(withMarkdown(draft), withMarkdown(base))).toBe(false);
    expect(hasTextChanges(withMarkdown(base), withMarkdown(draft))).toBe(false);
  });

  it.each([
    ["시작\n목록", "시작\n  목록"],
    ["시작\n끝", "시작\n\n끝"],
    ["문서  제목", "문서 제목"],
    ["다른문서", "다른 문서"],
    ["기존 본문", "변경된 본문"],
  ])("들여쓰기, 문단 구분, 단어 사이 공백과 내용의 차이는 유지한다 (%j)", (base, draft) => {
    expect(hasTextChanges(withMarkdown(draft), withMarkdown(base))).toBe(true);
    expect(hasTextChanges(withMarkdown(base), withMarkdown(draft))).toBe(true);
  });

  it("실제 변경을 저장할 때는 본문 원문을 그대로 전달한다", () => {
    const markdown = "내용  \r\n  들여쓰기\n";
    expect(buildEdit({ title: "제목", markdown, type: "proposal", links: [] }).markdown).toBe(markdown);
  });
});

it("저장 용량이 부족하면 다른 저장 오류와 구분해 안내한다", () => {
  expect(describeSaveError(new AppError(403, "storage_limit_exceeded", ""))).toBe(messages.usage.storageFull);
  expect(describeSaveError(new AppError(403, "insufficient_scope", ""))).toBe(messages.document.saveFailed);
  expect(en).toHaveProperty([messages.usage.storageFull]);
});

it("수정 충돌 시 새로고침 전에 작성한 내용을 복사하도록 안내한다", () => {
  const message = describeSaveError(new AppError(412, "stale_version", ""));
  expect(message).toContain("먼저 복사");
  expect(en[messages.document.conflict]).toContain("Copy your edits before refreshing");
});
