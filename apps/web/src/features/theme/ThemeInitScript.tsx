"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { readPreference, THEME_INIT_SCRIPT } from "./model/theme";

export function ThemeInitScript() {
  const inserted = useRef(false);
  // 최초 문서의 첫 페인트에만 필요하다. 스트리밍 중 추가 전송이나 언어 전환 때는 삽입하지 않는다.
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />;
  });
  // 언어가 바뀌어 <html>이 다시 만들어지면 ThemeProvider가 없는 랜딩의 테마를 복원한다.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.hasAttribute("data-landing") && !root.hasAttribute("data-theme")) {
      root.dataset.theme = readPreference() === "light" ? "light" : "dark";
    }
  }, []);
  return null;
}
