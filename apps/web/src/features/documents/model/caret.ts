const COPIED = [
  "box-sizing", "width", "height", "overflow-x", "overflow-y", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "padding-top", "padding-right", "padding-bottom", "padding-left", "font-style", "font-variant", "font-weight", "font-stretch", "font-size",
  "line-height", "font-family", "text-align", "text-transform", "text-indent", "letter-spacing", "word-spacing", "tab-size",
] as const;

/** textarea 안 position 위치(캐럿)의 화면 좌표(textarea 좌상단 기준). 같은 서식의 숨은 div로 측정한다. */
export function caretCoordinates(textarea: HTMLTextAreaElement, position: number): { top: number; left: number; lineHeight: number } {
  const mirror = document.createElement("div");
  const computed = getComputedStyle(textarea);
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";
  for (const prop of COPIED) mirror.style.setProperty(prop, computed.getPropertyValue(prop));
  mirror.textContent = textarea.value.slice(0, position);
  const marker = document.createElement("span");
  marker.textContent = textarea.value.slice(position) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const lineHeight = Number.parseFloat(computed.lineHeight) || Number.parseFloat(computed.fontSize) * 1.5;
  const result = { top: marker.offsetTop + Number.parseFloat(computed.borderTopWidth), left: marker.offsetLeft + Number.parseFloat(computed.borderLeftWidth), lineHeight };
  document.body.removeChild(mirror);
  return result;
}
