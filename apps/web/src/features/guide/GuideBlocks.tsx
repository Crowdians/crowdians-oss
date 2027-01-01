import Link from "next/link";
import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { ClaudeConnectButton } from "@/features/connect/components/ClaudeConnectButton";
import { setupPrompt } from "@/features/landing/setup/prompt";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { Chevron } from "./GuideNav";
import type { Block, Guide, Section } from "./guides";
import { ViewTabs } from "./GuideView";
import { InlineText } from "./InlineText";
import { SetupCopy } from "./SetupCopy";
import s from "./GuideBlocks.module.scss";

export type GuideContext = { guide: Guide; locale: Locale; href: (url: string) => string; mcpUrl?: string; setupOrigin?: string };

const needsMcpUrl = (block: Block) => (block.kind === "code" || block.kind === "prompt") && block.text.ko.includes("{url}");

export function GuideTabs({ guide, locale, cards = false }: Pick<GuideContext, "guide" | "locale"> & { cards?: boolean }) {
  if (!guide.tabs) return null;
  return <ViewTabs cards={cards} label={translator(locale)("연결 방법 선택")}
    tabs={guide.tabs.map(tab => ({ id: tab.id, icon: tab.icon, label: tab.label[locale], method: tab.method?.[locale] }))} />;
}

function CardMark({ mark }: { mark: number | "terminal" | "chat" }) {
  if (typeof mark === "number") return <span className={s.number}>{mark}</span>;
  return <svg className={s.icon} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {mark === "terminal"
      ? <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m7 9 3 3-3 3m6 0h4" /></>
      : <path d="M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8l-5 4V7a3 3 0 0 1 3-3zm2 5h8m-8 4h5" />}
  </svg>;
}

function Blocks({ blocks, section, context }: { blocks: Block[]; section: Section; context: GuideContext }) {
  const { guide, locale, href, mcpUrl, setupOrigin } = context;
  const t = translator(locale);
  return blocks.map((block, i) => {
    switch (block.kind) {
      case "tabs":
        return <GuideTabs key={i} guide={guide} locale={locale} cards />;
      case "card":
        return <Link key={i} id={block.id} className={s.card} href={href(block.href)}>
          <CardMark mark={block.mark} />
          <span><b>{block.title[locale]}</b><span>{block.description[locale]}</span></span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
        </Link>;
      case "callout":
        return <div key={i} className={s.callout}><b>{block.title[locale]}</b><p><InlineText text={block.text[locale]} href={href} /></p></div>;
      case "more":
        if (!mcpUrl && block.blocks.some(needsMcpUrl)) return null;
        return <details key={i} className={s.disclosure}>
          <summary><span>{block.title[locale]}</span><Chevron /></summary>
          <div><Blocks blocks={block.blocks} section={section} context={context} /></div>
        </details>;
      case "row":
        return <div className={s.row} key={i}><b>{block.label[locale]}</b><span><InlineText text={block.text[locale]} href={href} /></span></div>;
      case "note":
        return <p key={i} className={s.note}><InlineText text={block.text[locale]} href={href} /></p>;
      case "subheading":
        return <h3 key={i}>{block.text[locale]}</h3>;
      case "steps":
        return <ol key={i} className={s.steps}>{block.items.map(item =>
          <li key={item.ko}><InlineText text={item[locale]} href={href} /></li>)}</ol>;
      case "link": {
        const { label } = block.link;
        const url = href(block.link.href);
        if (/^https:\/\//.test(url)) return <p key={i}><a href={url} target="_blank" rel="noopener noreferrer">{label[locale]}</a></p>;
        return <p key={i}>{url.startsWith("#") ? <a href={url}>{label[locale]}</a> : <Link href={url}>{label[locale]}</Link>}</p>;
      }
      case "claude-connect":
        return <ClaudeConnectButton key={i} locale={locale} />;
      case "setup":
        return setupOrigin
          ? <SetupCopy key={i} label={t("AI로 바로 기록 시작하기")} text={setupPrompt(locale, setupOrigin)} />
          : <blockquote key={i}>{t("CLI 배포와 공개 주소 설정 후 복사할 수 있어요.")}</blockquote>;
      case "code":
      case "prompt":
        if (needsMcpUrl(block) && !mcpUrl) {
          if (section.id !== "server") return null;
          return <blockquote key={i}>{locale === "ko" ? "MCP 서버 주소가 설정되지 않았어요. 저장소의 연결 탭에서 주소를 확인하세요." : "No MCP server URL is configured. Check your repository’s Connect tab."}</blockquote>;
        }
        return <CopyBlock key={i} guide={block.kind === "prompt" ? "ai" : undefined} label={section.heading[locale]}
          lines={[{ kind: "command", text: block.text[locale].replaceAll("{url}", () => mcpUrl ?? "") }]} />;
      case "p":
        if (section.id === "setup" && !setupOrigin) return null;
        if (block.needsUrl && !mcpUrl) return null;
        return <p key={i}><InlineText text={block.text[locale]} href={href} /></p>;
    }
  });
}

export function GuideSection({ section, context }: { section: Section; context: GuideContext }) {
  const { id, step, collapsed, hideHeading, view } = section;
  const heading = section.heading[context.locale];
  const blocks = <Blocks blocks={section.blocks} section={section} context={context} />;
  if (collapsed) return <details id={id} className={s.disclosure}>
    <summary><span>{heading}{collapsed.hint && <small>{collapsed.hint[context.locale]}</small>}</span><Chevron /></summary>
    <div>{blocks}</div>
  </details>;
  // 탭 안의 완료 확인은 위쪽 카드의 번호와 세로로 맞춘다.
  const className = step ? (step === "done" && view ? `${s.step} ${s.inset}` : s.step) : undefined;
  return <section className={className}>
    {step && (step === "done"
      ? <span className={`${s.number} ${s.done}`} aria-hidden="true"><Checkmark size={18} /></span>
      : <span className={s.number}>{step}</span>)}
    <h2 id={id} className={hideHeading && s.hiddenHeading}>{heading}</h2>
    {blocks}
  </section>;
}
