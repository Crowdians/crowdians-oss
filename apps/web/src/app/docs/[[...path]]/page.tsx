import { publicMetadata } from "@/app/public-site";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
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
  const role = (slug: string) => slug.startsWith("features/") ? t("핵심 기능 한눈에 보기 (개요)")
    : slug === "review" ? t("후보 검토·등록·근거 연결 단계별 사용법") : undefined;
  const pages = guides.map(g => ({ href: localHref(guideHref(g)), title: g.title[locale], group: g.group?.[locale], caption: role(g.slug) }));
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
        <details className={s.inlineContents} key={guide.slug}>
          <summary>{t("이 페이지 목차")} <span aria-hidden="true">▾</span></summary>
          <nav aria-label={t("이 페이지 목차")}>{sections.map(({ href, title }) =>
            <a href={href} key={href}>{title}</a>)}</nav>
        </details>
        {role(guide.slug) && <strong className={s.role}>{role(guide.slug)}</strong>}
        <p className={s.intro}>{guide.intro[locale]}</p>
        {guide.slug === "" && <div className={s.paths}>
          <div>
            <h2>{t("웹에서 바로 시작하기")}</h2>
            <p>{t("설치 없이 웹에서 저장소를 만들고 직접 문서를 정리해요.")}</p>
            <div><Link href="/repositories?create=repository">{t("저장소 만들기")} →</Link></div>
          </div>
          <div>
            <h2>{t("AI·프로젝트와 연결하기")}</h2>
            <p>{t("프로젝트 폴더(CLI)나 AI 앱(MCP)을 연결해 작업 기록을 모아요.")}</p>
            <div>
              <Link href={localHref("/docs/cli")}>{t("CLI 연결하기")}</Link>
              <Link href={localHref("/docs/mcp")}>{t("MCP 앱 연결하기")}</Link>
            </div>
          </div>
        </div>}
        {guide.slug === "privacy" && <aside className={s.privacy}>
          <strong>{t("시작 전 확인할 4가지")}</strong>
          <ul>
            <li><b>{t("로컬 저장")}</b> {t("CLI 후보는 제출할 때까지 내 기기에 남아요.")}</li>
            <li><b>{t("전송 범위")}</b> {t("CLI 제출에는 이전 수정본도 포함돼요. 원격 MCP는 미리보기 때도 내용을 전송해요.")}</li>
            <li><b>{t("유형 추천")}</b> {t("제출한 제목과 본문이 외부 분류 모델에 전달될 수 있어요.")}</li>
            <li><b>{t("접근 권한")}</b> {t("모든 저장소를 허용하면 이후에 만드는 비공개 저장소도 포함돼요.")}</li>
          </ul>
        </aside>}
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
                    {block.links.some(link => link.app) ? (
                      <div className={s.apps}>
                        {block.links.map(({ href, label, app }) => app && (
                          <a key={href} href={href.slice(href.indexOf("#"))}>
                            <AgentIcon agent={app.icon} decorative />
                            <span>{label[locale]}<small>{t(app.method)}</small></span>
                            <span aria-hidden="true">↓</span>
                          </a>
                        ))}
                      </div>
                    ) : block.links.map(link => <Link key={link.href} href={localHref(link.href)}>{link.label[locale]} →</Link>)}
                  </div>;
                case "row":
                  return <div className={s.row} key={i}><b>{block.label[locale]}</b>{block.text[locale]}</div>;
                case "link":
                  return /^https:\/\//.test(block.link.href)
                    ? <a key={i} href={block.link.href} target="_blank" rel="noopener noreferrer">{block.link.label[locale]} ↗</a>
                    : <Link key={i} href={localHref(block.link.href)}>{block.link.label[locale]} →</Link>;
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
                  const text = template.replaceAll("{url}", () => url ?? "");
                  const variant = guide.slug !== "cli" ? undefined : id === "existing-project" ? "ai" : "terminal";
                  const lines = variant === "terminal" ? text.split("\n") : [text];
                  return <CopyBlock key={i} guide={variant} label={heading[locale]}
                    lines={lines.map(text => ({ kind: "command", text }))} />;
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
