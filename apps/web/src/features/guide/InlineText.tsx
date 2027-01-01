import Link from "next/link";
import { Fragment, type ReactNode } from "react";

const TOKEN = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;

/** 가이드 문구의 **강조**, `코드`, [링크](주소)만 표시한다. */
export function InlineText({ text, href }: { text: string; href: (url: string) => string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(TOKEN)) {
    parts.push(text.slice(end, match.index));
    const [whole, strong, code, label, url] = match;
    // 같은 문서 안의 이동은 브라우저 기본 해시 이동을 쓴다.
    const target = url ? href(url) : "";
    parts.push(strong ? <strong><InlineText text={strong} href={href} /></strong> : code ? <code>{code}</code> : target.startsWith("#") ? <a href={target}>{label}</a> : <Link href={target}>{label}</Link>);
    end = match.index + whole.length;
  }
  parts.push(text.slice(end));
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>);
}
