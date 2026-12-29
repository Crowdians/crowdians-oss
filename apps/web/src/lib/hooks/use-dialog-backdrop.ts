import { useRef, type MouseEvent, type PointerEvent } from "react";

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  // 패딩도 dialog가 직접 받으므로 실제 경계 밖인지 확인한다.
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

export function useDialogBackdrop(close: () => void, busy = false) {
  const startedOnBackdrop = useRef(false);
  return {
    onPointerDown(event: PointerEvent<HTMLDialogElement>) {
      startedOnBackdrop.current = !busy && isBackdrop(event);
    },
    onPointerCancel() {
      startedOnBackdrop.current = false;
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      const startedOutside = startedOnBackdrop.current;
      startedOnBackdrop.current = false;
      if (!isBackdrop(event)) return;
      event.stopPropagation();
      if (startedOutside && !busy) close();
    },
  };
}
