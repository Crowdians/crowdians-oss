import { translator, type MessageKey } from "@/i18n/messages";

export const EXPERIENCE_LIMIT = 300;

export const questions = [
  {
    prompt: "최근에 어떤 결정을 두고 고민했나요?",
    example: "예) 출퇴근 시간을 줄이려고 회사 근처로 이사할지 고민했어요.",
  },
  {
    prompt: "일상에서 어떤 순간이 불편했나요?",
    example: "예) 친구들과 약속을 잡을 때 다들 가능한 날짜를 모으기 어려웠어요.",
  },
  {
    prompt: "최근에 새로 도전해 본 일이 있나요?",
    example: "예) 처음으로 동네 달리기 모임에 나가서 3km를 뛰었어요.",
  },
  {
    prompt: "어떤 서비스가 있으면 좋겠다고 생각했나요?",
    example: "예) 냉장고에 남은 재료로 만들 수 있는 요리를 알려주면 좋겠어요.",
  },
  {
    prompt: "최근 예상과 다른 결과가 나온 일이 있나요?",
    example: "예) 회의를 30분으로 줄였더니 오히려 결정을 더 빨리 내렸어요.",
  },
] as const satisfies readonly { prompt: MessageKey; example: MessageKey }[];

// 기존 단일 텍스트 필드에 응답 당시 화면에 보인 질문도 함께 보존한다.
export function formatExperience(question: string, answer: string) {
  const text = answer.trim();
  return text ? question + "\n" + text : "";
}

export function parseExperience(value: string | null) {
  const text = value ?? "";
  const separator = text.indexOf("\n");
  if (separator !== -1) {
    const firstLine = text.slice(0, separator).replace(/\r$/, "");
    const english = translator("en");
    const index = questions.findIndex(({ prompt }) => firstLine === prompt || firstLine === english(prompt));
    if (index !== -1) return { index, answer: text.slice(separator + 1) };
  }
  return { index: 0, answer: text };
}

/**
 * Resolves the experience string to submit.
 * Preserves the original raw value when unedited (including legacy free text),
 * and keeps the restored answer when the user browsed to another blank question.
 */
export function resolveExperienceSubmission({
  initialRaw,
  parsed,
  currentIndex,
  answers,
  translate,
}: {
  initialRaw: string;
  parsed: { index: number; answer: string };
  currentIndex: number;
  answers: Record<number, string>;
  translate: (key: MessageKey) => string;
}) {
  const currentAnswer = answers[currentIndex] ?? "";
  const restoredAnswer = answers[parsed.index] ?? "";
  if (currentIndex === parsed.index && currentAnswer === parsed.answer) {
    return initialRaw;
  }
  if (currentIndex !== parsed.index && currentAnswer.trim() === "" && restoredAnswer.trim() !== "") {
    if (restoredAnswer === parsed.answer) return initialRaw;
    const restoredPrompt = (questions[parsed.index] ?? questions[0]).prompt;
    return formatExperience(translate(restoredPrompt), restoredAnswer);
  }
  const currentPrompt = (questions[currentIndex] ?? questions[0]).prompt;
  return formatExperience(translate(currentPrompt), currentAnswer);
}

// 커서 뒤의 기존 문장은 보존하고, 방금 입력한 부분만 글자 수에 맞춘다.
export function limitAnswer(value: string, caret: number) {
  const tail = value.slice(caret);
  const room = Math.max(0, EXPERIENCE_LIMIT - [...tail].length);
  return [...value.slice(0, caret)].slice(0, room).join("") + tail;
}

/**
 * Applies the 300-character limit unless composition is active or the answer
 * was already over the limit before this edit/composition started.
 */
export function applyAnswerLimit(value: string, caret: number, baseCount: number, composing: boolean) {
  if (composing || baseCount > EXPERIENCE_LIMIT) return value;
  return limitAnswer(value, caret);
}

/** Returns true when the experience that would actually be submitted was edited and exceeds the limit. */
export function isSubmittedExperienceOverLimit({
  parsed,
  currentIndex,
  answers,
}: {
  parsed: { index: number; answer: string };
  currentIndex: number;
  answers: Record<number, string>;
}) {
  const currentAnswer = answers[currentIndex] ?? "";
  const restoredAnswer = answers[parsed.index] ?? "";
  if (currentIndex === parsed.index) {
    return currentAnswer !== parsed.answer && [...currentAnswer].length > EXPERIENCE_LIMIT;
  }
  if (currentAnswer.trim() !== "") {
    return [...currentAnswer].length > EXPERIENCE_LIMIT;
  }
  return restoredAnswer !== parsed.answer && [...restoredAnswer].length > EXPERIENCE_LIMIT;
}
