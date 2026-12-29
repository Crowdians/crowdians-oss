"use client";

import { useEffect, useState } from "react";

// 입력이 멈춘 뒤 delay(ms)가 지나야 값을 반영한다(검색 요청 횟수 줄이기).
export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
