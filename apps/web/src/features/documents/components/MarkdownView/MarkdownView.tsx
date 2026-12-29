import Link from "next/link";
import { fromDocumentLink } from "@/features/analytics/activity";
import Markdown, { type AllowElement, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { LinkedDocument } from "../../model/types";
import styles from "./MarkdownView.module.scss";

type Parent = NonNullable<Parameters<AllowElement>[2]>;
type Element = Parameters<AllowElement>[0];

// GFM 파싱 후 텍스트만 변환한다. 코드·링크 안의 대괄호는 그대로 둔다.
function wikiLinks(links: LinkedDocument[]) {
  const targets = new Map<string, string>();
  for (const link of links) {
    if (link.kind !== "registered" || !link.title) continue;
    const key = link.title.toLowerCase();
    if (!targets.has(key)) targets.set(key, link.targetDocumentId);
  }

  function visit(parent: Parent) {
    for (let i = parent.children.length - 1; i >= 0; i--) {
      const child = parent.children[i];
      if (child?.type === "element" && !["a", "code", "pre"].includes(child.tagName)) visit(child);
      if (child?.type !== "text" || !child.value.includes("[[")) continue;
      const nodes = child.value.split(/(\[\[[^\]\n]+\]\])/g).map<Element["children"][number]>((value, index) => {
        if (index % 2 === 0) return { type: "text", value };
        const title = value.slice(2, -2).trim();
        const id = targets.get(title.toLowerCase());
        return {
          type: "element", tagName: id ? "a" : "strong",
          properties: id ? { href: "/documents/" + encodeURIComponent(id) } : {},
          children: [{ type: "text", value: title }],
        };
      });
      parent.children.splice(i, 1, ...nodes);
    }
  }
  return visit;
}

const components: Components = {
  p: ({ node, children }) => <p data-offset={node?.position?.start.offset}>{children}</p>,
  li: ({ node, children }) => <li data-offset={node?.position?.start.offset}>{children}</li>,
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
  table: ({ children }) => <div className={styles.table}><table>{children}</table></div>,
  img: ({ alt }) => <>{alt}</>,
  a: ({ href, children, title }) => {
    if (!href) return <>{children}</>;
    if (/^\/documents\/(?!\.\.?(?:[?#]|$))[^/?#]+(?:[?#]|$)/.test(href)) {
      return (
        <Link href={href} title={title} className={styles.documentLink} onClickCapture={fromDocumentLink("link")}>
          <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 2H14L19 7V22H5ZM14 2V7H19M9 12H15M9 16H14" />
          </svg>
          <span>{children}</span>
        </Link>
      );
    }
    if (/^(https?:)?\/\//i.test(href)) {
      return <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>;
    }
    return <a href={href} title={title}>{children}</a>;
  },
};

export function MarkdownView({ markdown, links }: { markdown: string; links: LinkedDocument[] }) {
  return (
    <div className={styles.root}>
      <Markdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[[wikiLinks, links]]} components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
