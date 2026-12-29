import { isAtLeastMinAge, isValidDate } from "./options";

export function birthDateError(year: string, month: string, day: string, now = new Date()) {
  if (!year || !month || !day) {
    return { message: "생년월일을 모두 입력해 주세요.", year: !year, month: !month, day: !day };
  }
  if (!isValidDate(Number(year), Number(month), Number(day))) {
    return { message: "올바른 날짜를 입력해 주세요.", year: false, month: false, day: true };
  }
  if (!isAtLeastMinAge(Number(year), Number(month), Number(day), now)) {
    return { message: "만 14세 이상만 가입할 수 있어요.", year: true, month: true, day: true };
  }
  return null;
}

const pad = (value: number, length: number) => String(value).padStart(length, "0");

export function toBirthDate({ year, month, day }: { year: number; month: number; day: number }) {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}
