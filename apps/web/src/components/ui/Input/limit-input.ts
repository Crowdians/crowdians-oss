// API는 유니코드 코드 포인트를 센다. selectionEnd는 브라우저가 제공하는 UTF-16 위치다.
export function limitInput(value: string, limit: number, selectionEnd = value.length) {
  const excess = [...value].length - limit;
  if (excess <= 0) return value;

  // 중간에 입력하거나 붙여넣어도 커서 뒤에 있던 기존 글자는 보존한다.
  const before = [...value.slice(0, selectionEnd)];
  return before.slice(0, Math.max(0, before.length - excess)).join("") + value.slice(selectionEnd);
}
