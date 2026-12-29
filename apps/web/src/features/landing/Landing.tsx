import { setupPrompt } from "./setup/prompt";
import Image from "next/image";
import Link from "next/link";
import { ClaudeConnectButton } from "@/features/connect/components/ClaudeConnectButton";
import { ArrowRight } from "@/components/ui/ArrowRight";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { SetupPrompt, ServerAddress } from "./SetupPrompt";
import { AgentLines } from "./AgentLines";
import { HeroStory } from "./HeroStory";
import { Integrations } from "./Integrations";
import { Features } from "./Features";
import { Reveal } from "./Reveal";
import { PublicHeader } from "@/features/guide/PublicHeader";
import styles from "./Landing.module.scss";

const questions = [
  ["내 기록이 공개되나요?", "저장소는 비공개이며 다른 사용자에게 공개되지 않아요."],
  ["다른 AI가 기록을 어떻게 다시 쓰나요?", "연결된 AI는 MCP·CLI의 검색과 읽기로 저장소 문서를 찾아 쓸 수 있어요. 필요할 때 \"Crowdians에서 찾아줘\"라고 요청하세요."],
  ["대화 내용이 통째로 저장되나요?", "아니요. 대화 전체를 자동으로 보내지 않아요. MCP는 기록을 요청한 후보와 링크를, CLI는 직접 제출한 후보와 수정 이력·연결된 커밋 정보를 보내요."],
  ["보내면 바로 문서가 되나요?", "아니요. 검토함에 도착한 후보를 확인하고 등록해야 문서가 돼요."],
  ["추천받은 유형을 바꿀 수 있나요?", "네. 등록 전에 직접 고를 수 있어요."],
  ["AI와 어떻게 연결하나요?", "AI 앱에 MCP 서버 주소를 입력하거나 터미널에서 CLI를 설치하세요."],
  ["AI 없이도 쓸 수 있나요?", "네. 웹에서 저장소를 만들고 문서를 직접 쓸 수 있어요."],
] as const;

const problems = [
  ["결정이 AI마다 흩어져요","어떤 대화는 Claude에, 어떤 작업은 Codex에 남아 한곳에서 볼 수 없어요."],
  ["새 세션은 늘 처음부터","다른 AI로 넘어갈 때마다 지난 결정과 제약을 다시 설명해야 해요."],
  ["이유가 남지 않아요","무엇을 정했는지는 남아도 왜 그렇게 정했는지는 사라져요."],
] as const;

function Brand() {
  return <span className={styles.brand}><Image unoptimized src="/landing/brand.webp" alt="" width={32} height={32} />Crowdians</span>;
}

export const description = [
  "AI와 함께 내린 결정과 이유를 문서로 남기세요.",
  "새로운 대화를 시작하거나 다른 AI로 옮겨도, 필요한 순간에 다시 꺼내 쓸 수 있어요.",
];

export function Landing({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const origin = process.env.SETUP_ORIGIN;
  const prompt = setupPrompt(locale, origin || (process.env.AUTH_URL?.startsWith("https://") ? new URL(process.env.AUTH_URL).origin : ""));
  const getStarted = (
    <LinkButton href="/login" size="lg" className={styles.getStarted}>
      {t("시작하기")} <ArrowRight />
    </LinkButton>
  );
  return (
    <div className={styles.page}>
      <PublicHeader />
      <main>
        <Reveal />
        <section className={styles.hero}>
          <h1>{t("AI는 여러 개,")} <span>{t("기억은 한곳에.")}</span></h1>
          <p>{description.map((sentence, index) =>
            <span key={sentence}>{index ? " " : ""}{t(sentence)}</span>)}</p>
          <div className={styles.actions}>{getStarted}<SetupPrompt prompt={origin ? prompt : ""} /></div>
          <HeroStory />
          <Integrations />
          <div className={styles.claude}><ClaudeConnectButton locale={locale} /></div>
        </section>
        <section data-reveal="">
          <span className={styles.eyebrow}>{t("왜 필요할까요")}</span>
          <h2>{t("AI를 바꿀 때마다 처음부터 다시?")}</h2>
          <div className={styles.problems}>
            {problems.map(([title, body], i) => <article data-reveal="" key={title}>
              <div className={styles.scene} aria-hidden="true">
                {i === 0 ? <div className={styles.chat}><span>✓　{t("배송비를 장바구니에서 보여 주자")}</span></div>
                  : i === 1 ? <div className={styles.stack}><small>•••　{t("새 대화")}</small>{t("어디까지 정했었죠?")}</div>
                  : <div className={styles.trail}>{["생각","제안","근거는?","결정"].map((key, j) => <span key={key}><b>{j === 2 ? "?" : j+1}</b>{t(key)}</span>)}</div>}
              </div>
              <h3>{t(title)}</h3><p>{t(body)}</p></article>)}
          </div>
        </section>
        <Features prompt={prompt} />
        <section className={styles.trust} data-reveal="">
          <h2>{t("내 기록은 내가 관리해요.")}</h2>
          <dl>
            {([
              ["내 기기에 먼저 저장", "CLI로 정리한 기록은 프로젝트별로 내 기기에 먼저 저장돼요."],
              ["확인한 내용만 전송", "AI에게 전송을 요청하고, 보낼 내용과 저장소를 확인한 뒤 검토함으로 보내세요."],
              ["비공개 저장소", "저장소에 등록한 문서는 다른 사용자에게 공개되지 않아요."],
              ["직접 관리하는 연결 권한", "어떤 AI에 어떤 저장소를 연결할지 직접 고르고, 언제든 연결을 해제할 수 있어요."],
            ] as const).map(([title, text]) => <div key={title}><dt>{t(title)}</dt><dd>{t(text)}</dd></div>)}
          </dl>
          <p>{t("유형 추천을 위해 제출한 후보의 제목과 본문이 외부 분류 모델로 전송될 수 있어요.")} <Link href="/privacy">{t("개인정보처리방침 보기")} ↗</Link></p>
        </section>
        <section id="faq" className={styles.faq}>
          <h2>{t("자주 묻는 질문")}</h2>
          <div>
            {questions.map(([question, answer], index) => (
              <details data-reveal="" key={question} open={index === 0}>
                <summary>{t(question)}</summary>
                <p>{t(answer)}{question === "AI와 어떻게 연결하나요?" && <> <Link href="/docs/cli">{t("CLI 시작하기")} ↗</Link>{process.env.MCP_SERVER_URL && <ServerAddress url={process.env.MCP_SERVER_URL} /> }</>}</p>
              </details>
            ))}
          </div>
        </section>
        <section data-reveal="" className={styles.last}><AgentLines direction="out" /><h2>{t("다음 AI도, 같은 결정에서 시작하게.")}</h2>{getStarted}</section>
      </main>
      <footer className={styles.footer}>
        <Brand />
        <Link href="/terms">{t("이용약관")}</Link>
        <Link href="/privacy">{t("개인정보처리방침")}</Link>
        <a href="mailto:support@crowdians.com">support@crowdians.com</a>
      </footer>
    </div>
  );
}
