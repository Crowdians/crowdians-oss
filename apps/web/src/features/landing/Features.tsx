"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { Author } from "@/components/ui/Author/Author";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { Terminal } from "./Terminal";
import s from "./Features.module.scss";

const tabs = ["정보", "참고", "백링크"];
const id = "243ff6ae-9371-4aac-88f5-3e1d13a0576c";
export function Features({ prompt }: { prompt: string }) {
  const { t, locale } = useLocale();
  const [tab, setTab] = useState(0);
  const [replay, setReplay] = useState(0);
  const buttons = useRef<HTMLDivElement>(null);
  function open(index: number) {
    setTab(index);
    buttons.current?.querySelectorAll("button")[index]?.focus();
  }
  return <div className={s.band}>
    <section id="features">
      <div data-reveal="">
        <small>{t("01 / 로컬 기록")}</small>
        <h2>{t("일하는 동안,")}<br/>{t("중요한 결정은 기록으로.")}</h2>
        <p>{t("AI가 대화에서 정한 내용과 그 이유를 정리해 내 기기에 먼저 저장해요.")}</p>
        <p>{t("따로 메모할 필요 없이, 남기고 싶은 기록만 확인하고 Crowdians로 보내세요.")}</p>
        <div className={s.links}>
          <Link href={`/${locale}/docs/cli`}>{t("CLI 시작하기")} →</Link>
          <Link href={`/${locale}/docs/features/capture`}>{t("로컬 기록 자세히 보기")} →</Link>
        </div>
      </div>
      <div data-reveal=""><Terminal prompt={prompt} /></div>
    </section>
    <section>
      <div data-reveal="">
        <small>{t("02 / 문서 상세")}</small>
        <h2>{t("결과뿐 아니라,")}<br/>{t("왜 그렇게 정했는지까지.")}</h2>
        <p>{t("AI가 정리한 내용을 직접 확인하고 문서로 남기세요.")}</p>
        <p>{t("결정의 근거가 된 자료부터 이후에 영향을 받은 문서까지 연결해 두면, 시간이 지나도 생각의 흐름을 따라갈 수 있어요.")}</p>
        <div className={s.links}>
          <button type="button" onClick={() => open(2)}>{t("백링크 보기")} →</button>
          <Link href={`/${locale}/docs/features/links`}>{t("문서 연결 자세히 보기")} →</Link>
        </div>
      </div>
      <div className={s.paper} data-reveal="">
        <header>{t("스토어 개편")}　 /　{t("문서")}<span>{t("비공개")}</span></header>
        <article>
          <h3>{t("장바구니에서 배송비를 미리 보여 주기로 했다")}</h3>
          <b>{t("결정")}</b>
          <p>{t("결제 전에 예상 배송비를 알 수 있도록 장바구니에서 주문 금액과 함께 보여 준다.")}</p>
          <b>{t("이유")}</b>
          <p>{t("인터뷰 참여자 8명 중 5명이 결제 단계에서야 배송비를 알게 돼 구매를 망설였다고 했다.")}</p>
          <button type="button" onClick={() => open(1)}>↗ {t("구매 이탈 인터뷰")}</button>
        </article>
        <aside>
          <div ref={buttons} role="tablist" aria-label={t("문서 정보")}>
            {tabs.map((name,i) => <button key={name} id={"preview-"+i} type="button" role="tab"
              aria-selected={tab===i} aria-controls="preview-content" tabIndex={tab===i?0:-1} onClick={() => setTab(i)}
              onKeyDown={e => {
                const next = {ArrowRight:(i+1)%3,ArrowLeft:(i+2)%3,Home:0,End:2}[e.key];
                if (next !== undefined) { e.preventDefault(); open(next); }
              }}>{t(name)}</button>)}
          </div>
          <div role="tabpanel" id="preview-content" aria-labelledby={"preview-"+tab} aria-live="polite">
            {tab===0 ? <>
              <dl>
                <dt>{t("유형")}</dt><dd><DocTypeBadge type="decision" /></dd>
                <dt>{t("작성자")}</dt><dd><Author agent="claude-code" /></dd>
                <dt>{t("공개 범위")}</dt><dd>{t("비공개")}</dd>
                <dt>{t("문서 ID")}</dt><dd>D-042</dd>
              </dl>
              <strong>{t("CLI로 불러오기")}</strong><code>crowdians read {id}</code>
            </> : <>
              <span>{t(tabs[tab] ?? "정보")}　1</span>
              <b>{t(tab===1 ? "구매 이탈 인터뷰" : "장바구니 금액 표시 기준")}</b>
              <DocTypeBadge type={tab===1 ? "evidence" : "decision"} />
            </>}
          </div>
        </aside>
      </div>
    </section>
    <section>
      <div data-reveal="">
        <small>{t("03 / 문서 탐색")}</small>
        <h2>{t("Claude에서 정하고,")}<br/>{t("Codex에서 이어 가세요.")}</h2>
        <p>{t("새 프로젝트에서 같은 저장소를 연결하면 지난 결정을 처음부터 설명할 필요가 없어요.")}</p>
        <p>{t("“배송비를 장바구니에서 보여 주기로 한 이유가 뭐였지?”")}</p>
        <p>{t("연결한 AI가 Crowdians에서 관련 문서를 찾아 다음 작업에 활용해요.")}</p>
        <div className={s.links}>
          <button type="button" onClick={() => setReplay(value => value+1)}>{t("검색 과정 다시 보기")} →</button>
          <Link href={`/${locale}/docs/features/ai`}>{t("AI 연결 자세히 보기")} →</Link>
        </div>
      </div>
      <div data-reveal=""><Terminal key={replay} documentId={id} /></div>
    </section>
  </div>;
}
