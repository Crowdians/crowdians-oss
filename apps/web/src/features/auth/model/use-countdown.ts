"use client";

import { useEffect, useState } from "react";

export function formatClock(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return { minutes: String(m), seconds: String(s).padStart(2, "0") };
}

// 서버가 준 만료·재발송 시각(epoch ms)까지 남은 초. 시각 자체를 기준으로 하므로 새로고침해도 이어진다.
export function useRemainingSeconds(deadlineMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, Math.ceil((deadlineMs - now) / 1000));
}
