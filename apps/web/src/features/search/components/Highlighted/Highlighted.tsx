import { Fragment } from "react";

// 평문 안에서 검색어의 각 단어(공백 구분, 대소문자 무시)를 굵게 보여 준다. 겹치거나 맞닿은 단어는 하나로 묶는다. HTML로 해석하지 않는다.
export function Highlighted({ text, term }: { text: string; term: string }) {
  const words = new Set(term.toLowerCase().split(/\s+/).filter(Boolean));
  const lower = text.toLowerCase();
  const hits = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + word.length)) {
      hits.fill(true, at, at + word.length);
    }
  }
  const parts: { text: string; hit: boolean }[] = [];
  for (let from = 0, to = 0; from < text.length; from = to) {
    const hit = hits[from]!;
    while (to < text.length && hits[to] === hit) to += 1;
    parts.push({ text: text.slice(from, to), hit });
  }
  return <>{parts.map((p, i) => <Fragment key={i}>{p.hit ? <strong>{p.text}</strong> : p.text}</Fragment>)}</>;
}
