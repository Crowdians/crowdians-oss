import { describe, expect, it } from "vitest";
import { translator } from "@/i18n/messages";
import { applyAnswerLimit, formatExperience, isSubmittedExperienceOverLimit, limitAnswer, parseExperience, questions, resolveExperienceSubmission } from "./experience";

describe("온보딩 최근 경험", () => {
  it("한영 질문 5개에 각기 다른 예시를 제공한다", () => {
    const en = translator("en");
    expect(new Set(questions.map(({ prompt }) => prompt)).size).toBe(5);
    expect(new Set(questions.map(({ example }) => en(example))).size).toBe(5);
    for (const { prompt, example } of questions) {
      expect(en(prompt)).not.toBe(prompt);
      expect(en(example)).not.toBe(example);
    }
  });

  it("빈 답변이면 질문도 저장하지 않는다", () => {
    expect(formatExperience("질문", "  \n ")).toBe("");
  });

  it("현재 질문과 답변의 줄바꿈을 유지한다", () => {
    expect(formatExperience("질문", " 하나\n둘 ")).toBe("질문\n하나\n둘");
  });

  it("300번째 이모지는 유지하고 이후 글자는 제한한다", () => {
    const full = "한".repeat(299) + "😀";
    expect(limitAnswer(full + "끝", full.length + 1)).toBe(full);
  });

  it("중간에 붙여넣어도 기존 뒷부분은 지우지 않는다", () => {
    expect(limitAnswer("가".repeat(302) + "끝", 302)).toBe("가".repeat(299) + "끝");
  });
});

describe("parseExperience", () => {
  it.each(["ko", "en"] as const)("restores each %s prompt and multiline answer", (locale) => {
    const translate = translator(locale);
    questions.forEach(({ prompt }, index) => {
      const answer = "First line\n\nLast line";
      expect(parseExperience(formatExperience(translate(prompt), answer))).toEqual({ index, answer });
    });
  });

  it("preserves unrecognized text beyond the answer limit", () => {
    const answer = "Legacy question\n" + "x".repeat(350);
    expect(parseExperience(answer)).toEqual({ index: 0, answer });
    expect(parseExperience(questions[2].prompt)).toEqual({ index: 0, answer: questions[2].prompt });
  });

  it("starts with an empty answer for missing experience", () => {
    expect(parseExperience(null)).toEqual({ index: 0, answer: "" });
  });
});

describe("resolveExperienceSubmission", () => {
  const ko = translator("ko");

  it("preserves restored experience when browsing to another blank question", () => {
    const initialRaw = formatExperience(ko(questions[2].prompt), "Tried running 3km");
    const parsed = parseExperience(initialRaw);
    expect(resolveExperienceSubmission({
      initialRaw,
      parsed,
      currentIndex: 3,
      answers: { [parsed.index]: parsed.answer },
      translate: ko,
    })).toBe(initialRaw);
  });

  it("clears experience when the user explicitly empties the restored answer", () => {
    const initialRaw = formatExperience(ko(questions[1].prompt), "Old answer");
    const parsed = parseExperience(initialRaw);
    expect(resolveExperienceSubmission({
      initialRaw,
      parsed,
      currentIndex: parsed.index,
      answers: { [parsed.index]: "" },
      translate: ko,
    })).toBe("");
  });

  it("preserves legacy free text without prepending question 0 when unedited", () => {
    const initialRaw = "Legacy free-text answer without a prompt header";
    const parsed = parseExperience(initialRaw);
    expect(resolveExperienceSubmission({
      initialRaw,
      parsed,
      currentIndex: 0,
      answers: { 0: initialRaw },
      translate: ko,
    })).toBe(initialRaw);
  });

  it("saves the new question when the user writes an answer on another question", () => {
    const initialRaw = formatExperience(ko(questions[0].prompt), "Old answer");
    const parsed = parseExperience(initialRaw);
    expect(resolveExperienceSubmission({
      initialRaw,
      parsed,
      currentIndex: 4,
      answers: { 0: "Old answer", 4: "New unexpected result" },
      translate: ko,
    })).toBe(formatExperience(ko(questions[4].prompt), "New unexpected result"));
  });
});

describe("IME composition and over-limit checks", () => {
  it("still enforces the 300-char limit when IME composition ends from 300 chars", () => {
    const base = "가".repeat(300);
    // During composition, 301 chars is temporarily allowed.
    const during = applyAnswerLimit(base + "나", 301, 300, true);
    expect([...during].length).toBe(301);
    // On compositionEnd, baseCount (300) is used so it trims back to 300.
    const ended = applyAnswerLimit(during, 301, 300, false);
    expect([...ended].length).toBe(300);
    expect(ended).toBe(base);
  });

  it("does not truncate an already over-limit legacy answer while editing down", () => {
    const legacy = "x".repeat(340);
    expect(applyAnswerLimit(legacy, 340, 350, false)).toBe(legacy);
  });

  it("blocks saving when a restored over-limit answer was edited even after switching to a blank question", () => {
    const parsed = { index: 0, answer: "x".repeat(350) };
    // Unedited legacy answer is allowed.
    expect(isSubmittedExperienceOverLimit({ parsed, currentIndex: 0, answers: { 0: parsed.answer } })).toBe(false);
    // Edited to 340 chars is blocked both on index 0 and after switching to blank index 1.
    const edited = "x".repeat(340);
    expect(isSubmittedExperienceOverLimit({ parsed, currentIndex: 0, answers: { 0: edited } })).toBe(true);
    expect(isSubmittedExperienceOverLimit({ parsed, currentIndex: 1, answers: { 0: edited } })).toBe(true);
  });
});
