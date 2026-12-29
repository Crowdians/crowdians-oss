import { publicMetadata } from "@/app/public-site";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ClaudeConnectButton } from "@/features/connect/components/ClaudeConnectButton";
import { ACCESS_COOKIE, sessionRejected } from "@/server/session-cookies";
import { requestLocale } from "@/i18n/server";
import { translator } from "@/i18n/messages";
import { SetupCopy } from "@/features/guide/SetupCopy";
import { CopyBlock } from "@/components/ui/CopyBlock/CopyBlock";
import { PublicHeader } from "@/features/guide/PublicHeader";
import { Contents, GuideNav } from "@/features/guide/GuideNav";
import { guides, findGuide, guideHref } from "@/features/guide/guides";
import { setupPrompt } from "@/features/landing/setup/prompt";
import markdown from "@/features/documents/components/MarkdownView/MarkdownView.module.scss";
import s from "./page.module.scss";

type Props = { params: Promise<{ path?: string[] }> };

function resolveGuide(path?: string[]) {
  const isIndex = path?.length === 1 && path[0] === "features";
  const guide = isIndex ? guides.find(page => page.slug.startsWith("features/")) : findGuide(path);
  if (!guide) notFound();
  return { guide, isIndex };
}

export async function generateMetadata({ params }: Props) {
  const { guide } = resolveGuide((await params).path);
  const locale = await requestLocale();
  return publicMetadata(guideHref(guide), guide.title[locale] + " | Crowdians", guide.intro[locale], locale);
}

export default async function Page({ params }: Props) {
  const { guide, isIndex } = resolveGuide((await params).path);
  const locale = await requestLocale();
  if (isIndex) redirect(`/${locale}${guideHref(guide)}`);
  const ko = locale === "ko";
  const t = translator(locale);
  const localHref = (url: string) => /^\/(docs|privacy|terms)(?:\/|#|$)/.test(url) ? "/" + locale + url : url;
  const pages = guides.map(g => ({ href: localHref(guideHref(g)), title: g.title[locale], group: g.group?.[locale] }));
  const sections = guide.sections.map(({ id, heading }) => ({ href: "#" + id, title: heading[locale] }));
  const next = guides[(guides.indexOf(guide) + 1) % guides.length]!;
  const url = process.env.MCP_SERVER_URL?.trim();
  const origin = process.env.SETUP_ORIGIN;
  const jar = await cookies();
  return <div>
    <PublicHeader docs signedIn={Boolean(jar.get(ACCESS_COOKIE)?.value) && !sessionRejected(jar)} />
    <main className={s.layout}>
      <GuideNav pages={pages} active={{ href: localHref(guideHref(guide)), title: guide.title[locale], group: guide.group?.[locale] }} />
      <article className={markdown.root}>
        <h1>{guide.title[locale]}</h1>
        <p className={s.intro}>{guide.intro[locale]}</p>
        {guide.sections.map(({ id, heading, blocks }) =>
          <section key={id}>
            <h2 id={id}>{heading[locale]}</h2>
            {blocks.map((block, i) => {
              switch (block.kind) {
                case "step":
                  return <div key={i} className={s.step}>
                    <span>{block.number}</span>
                    <b>{block.title[locale]}</b>
                    <p>{block.description[locale]}</p>
                    {block.links.map(link => <Link key={link.href} href={localHref(link.href)}>{link.label[locale]} →</Link>)}
                  </div>;
                case "row":
                  return <div className={s.row} key={i}><b>{block.label[locale]}</b>{block.text[locale]}</div>;
                case "link":
                  return <Link key={i} href={localHref(block.link.href)}>{block.link.label[locale]} →</Link>;
                case "claude-connect":
                  return <ClaudeConnectButton key={i} locale={locale} />;
                case "setup":
                  return origin
                    ? <SetupCopy key={i} label={t("AI로 바로 기록 시작하기")} text={setupPrompt(locale, origin)} />
                    : <blockquote key={i}>{t("CLI 배포와 공개 주소 설정 후 복사할 수 있어요.")}</blockquote>;
                case "code": {
                  const template = block.text[locale];
                  if (template.includes("{url}") && !url) {
                    if (id !== "server") return null;
                    return <blockquote key={i}>{ko ? "MCP 서버 주소가 설정되지 않았어요. 저장소의 연결 탭에서 주소를 확인하세요." : "No MCP server URL is configured. Check your repository’s Connect tab."}</blockquote>;
                  }
                  return <CopyBlock key={i} label={heading[locale]} lines={[{ kind:"command", text:template.replaceAll("{url}", () => url ?? "") }]} />;
                }
                case "p":
                  if (id === "setup" && !origin) return null;
                  if (id === "server" && !url) return null;
                  return <p key={i}>{block.text[locale]}</p>;
              }
            })}
          </section>)}
        <footer><small>{ko ? "다음 가이드" : "Next guide"}</small>
          <Link href={localHref(guideHref(next))}>{next.title[locale]} →</Link>
        </footer>
      </article>
      <Contents sections={sections} />
    </main>
  </div>;
}
