"use client";

import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { useLocale } from "@/i18n/LocaleProvider";
import s from "./HeroCodexScene.module.scss";

const id = "243ff6ae-9371-4aac-88f5-3e1d13a0576c";

export function HeroCodexScene({ title }: { title: string }) {
  const { t } = useLocale();
  return <div className={s.scene}>
    <div className={s.later}><b>{t("일주일 뒤.")}</b> {t("다른 AI, 같은 맥락.")}</div>
    <div className={s.terminal}>
      <div className={s.bar}><i /><i /><i /><AgentIcon agent="codex" size={16} decorative />Codex<span>~/store-mobile</span></div>
      {/* 줄이 늘거나 줄면 SCSS의 $lines도 바꾼다. */}
      <div className={s.output}>
        <div className={s.input}>{t("새 앱도 결제 화면이 같아. 배송비를 왜 장바구니에서 보여 주지?")}</div>
        <div className={s.tool}>crowdians search &quot;{t("배송비")}&quot;</div>
        <div className={s.result}><b>{title}</b> · Decision<br />{id}</div>
        <div className={s.tool}>crowdians read {id}</div>
        <div className={s.answer}>{t("결제할 때야 배송비를 알고 망설인 고객이 많아서, 장바구니에서 먼저 보여 주기로 했어요. 여기에도 주문 금액 옆에 넣을게요.")}</div>
      </div>
    </div>
  </div>;
}
