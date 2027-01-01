import type { Locale } from "@/i18n/locale";
import { publicMetadata, siteOrigin } from "@/app/public-site";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ACCESS_COOKIE, sessionRejected } from "@/server/session-cookies";
import { requestLocale } from "@/i18n/server";
import { translator } from "@/i18n/messages";
import { PublicFooter } from "@/features/guide/PublicFooter";
import { PublicHeader } from "@/features/guide/PublicHeader";
import { Contents, GuideNav } from "@/features/guide/GuideNav";
import { InlineContents } from "@/features/guide/InlineContents";
import { GuideView, ViewPanel } from "@/features/guide/GuideView";
import { GuideSection, GuideTabs, type GuideContext } from "@/features/guide/GuideBlocks";
import { guides, findGuide, guideHref, type Guide, type Section } from "@/features/guide/guides";
import markdown from "@/features/documents/components/MarkdownView/MarkdownView.module.scss";
import s from "./page.module.scss";

type Props = { params: Promise<{ path?: string[] }> };

function resolveGuide(path?: string[]) {
  const isIndex = path?.length === 1 && path[0] === "features";
  const guide = isIndex ? guides.find(page => page.slug.startsWith("features/")) : findGuide(path);
  if (!guide) notFound();
  return { guide, isIndex };
}

/** 같은 탭에 속하거나 함께 접히는 이웃 항목을 한 묶음으로 만든다. */
function groupSections(sections: Section[]) {
  const groups: Section[][] = [];
  for (const section of sections) {
    const last = groups.at(-1);
    const first = last?.[0];
    if (last && first && first.view === section.view && first.except === section.except && !first.collapsed === !section.collapsed) last.push(section);
    else groups.push([section]);
  }
  return groups;
}

function guideMetadata(guide: Guide, locale: Locale) {
  return {
    headline: guide.seoTitle?.[locale] ?? guide.title[locale],
    description: guide.seoDescription?.[locale] ?? guide.intro[locale],
  };
}

function guideSchema(guide: Guide, locale: Locale) {
  const origin = siteOrigin();
  const url = origin + "/" + locale + guideHref(guide);
  const crumbs = [
    { name: locale === "ko" ? "홈" : "Home", item: origin + "/landing/" + locale },
    { name: locale === "ko" ? "가이드" : "Guides", item: origin + "/" + locale + "/docs" },
  ];
  if (guide.slug) crumbs.push({ name: guide.title[locale], item: url });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
      },
      {
        "@type": "TechArticle",
        headline: guide.title[locale],
        description: guideMetadata(guide, locale).description,
        inLanguage: locale,
        url,
        publisher: { "@type": "Organization", name: "Crowdians" },
      },
    ],
  };
}

export async function generateMetadata({ params }: Props) {
  const { guide } = resolveGuide((await params).path);
  const locale = await requestLocale();
  const { headline, description } = guideMetadata(guide, locale);
  return publicMetadata(guideHref(guide), headline + " | Crowdians", description, locale);
}

export default async function Page({ params }: Props) {
  const { guide, isIndex } = resolveGuide((await params).path);
  const locale = await requestLocale();
  if (isIndex) redirect(`/${locale}${guideHref(guide)}`);
  const ko = locale === "ko";
  const t = translator(locale);
  const localHref = (url: string) => {
    if (url.startsWith(guideHref(guide) + "#")) return url.slice(url.indexOf("#"));
    return /^\/(docs|privacy|terms)(?:\/|#|$)/.test(url) ? "/" + locale + url : url;
  };
  const pages = guides.map(g => ({ href: localHref(guideHref(g)), title: g.title[locale], group: g.group?.[locale] }));
  const sections = guide.sections.filter(section => !section.collapsed).flatMap(({ id, heading, view, except, blocks }) => [
    { href: "#" + id, title: heading[locale], view, except },
    ...blocks.flatMap(block => block.kind === "card" && block.id ? [{ href: "#" + block.id, title: block.title[locale], view, except }] : []),
  ]);
  const anchors = Object.fromEntries(guide.sections.flatMap(({ id, view, blocks }) => view
    ? [id, ...blocks.flatMap(block => block.kind === "card" && block.id ? [block.id] : [])].map(anchor => [anchor, view]) : []));
  const next = guides[(guides.indexOf(guide) + 1) % guides.length]!;
  const context: GuideContext = {
    guide, locale, href: localHref, mcpUrl: process.env.MCP_SERVER_URL?.trim(), setupOrigin: process.env.SETUP_ORIGIN,
  };
  const jar = await cookies();
  return <div className={s.page}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(guideSchema(guide, locale)).replace(/</g, "\\u003c") }} />
    <PublicHeader docs signedIn={Boolean(jar.get(ACCESS_COOKIE)?.value) && !sessionRejected(jar)} />
    <main className={s.layout}>
      <GuideNav pages={pages} active={{ href: localHref(guideHref(guide)), title: guide.title[locale], group: guide.group?.[locale] }} />
      <GuideView key={guide.slug} initial={guide.initialTab ?? guide.tabs?.[0]?.id} anchors={anchors}>
      <article className={markdown.root}>
        <h1>{guide.title[locale]}</h1>
        <InlineContents sections={sections} />
        <p className={guide.tabs ? s.intro : `${s.intro} ${s.divided}`}>{guide.intro[locale]}</p>
        {guide.slug === "" && <GuideTabs guide={guide} locale={locale} />}
        {guide.slug === "privacy" && <aside className={s.privacy}>
          <strong>{t("시작 전 확인할 4가지")}</strong>
          <ul>
            <li><b>{t("로컬 저장")}</b> {t("CLI 후보는 제출할 때까지 내 기기에 남아요.")}</li>
            <li><b>{t("전송 범위")}</b> {t("CLI 제출에는 이전 수정본도 포함돼요. 원격 MCP는 미리보기 때도 내용을 전송해요.")}</li>
            <li><b>{t("유형 추천")}</b> {t("제출한 제목과 본문이 외부 분류 모델에 전달될 수 있어요.")}</li>
            <li><b>{t("접근 권한")}</b> {t("모든 저장소를 허용하면 이후에 만드는 비공개 저장소도 포함돼요.")}</li>
          </ul>
        </aside>}
        {groupSections(guide.sections).map(group => {
          const { id, view, except, collapsed } = group[0]!;
          return <ViewPanel key={id} view={view} except={except} className={collapsed ? s.disclosures : undefined}>
            {group.map(section => <GuideSection key={section.id} section={section} context={context} />)}
          </ViewPanel>;
        })}
        <footer><small>{ko ? "다음 가이드" : "Next guide"}</small>
          <Link href={localHref(guideHref(next))}>{next.title[locale]}</Link>
        </footer>
      </article>
      <Contents sections={sections} />
      </GuideView>
    </main>
    <div className={s.siteFooter}><PublicFooter locale={locale} /></div>
  </div>;
}
