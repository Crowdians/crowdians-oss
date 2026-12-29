"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { DemoSteps } from "./DemoSteps";
import s from "./Terminal.module.scss";

type Demo = { prompt: string; documentId?: never } | { documentId: string; prompt?: never };
type Line = [number, "input" | "tool" | "answer" | "result" | "busy" | "done", string, number?];

// 설치는 골라서 볼 때만 재생하고, 평소에는 대화부터 결정 기록까지 반복한다.
const chapters = [{ name: "설치", at: 0 }, { name: "대화", at: 19 }, { name: "결정 기록", at: 28.5 }] as const;
const conversation = chapters[1].at;

function script(locale: Locale, demo: Demo): Line[] {
  const t = translator(locale);
  const title = t("장바구니에서 배송비를 미리 보여 주기로 했다");
  const repository = "Repository · " + t("스토어 개편") + " (…)";
  if (demo.documentId !== undefined) return [
    [0,"answer",repository],
    [0.4,"input",t("Crowdians에서 배송비를 미리 보여 주기로 한 이유를 찾아 줘."),3],
    [3.5,"tool",'crowdians search "' + t("배송비") + '"'],
    [4,"result",title + " · Decision\n  " + demo.documentId],
    [5.6,"tool","crowdians read " + demo.documentId],
    [6,"busy",t("문서 읽는 중…")],
    [7,"result",t("인터뷰 참여자 8명 중 5명이 결제 단계에서야 배송비를 알게 돼 구매를 망설였다고 했다.")],
    [8,"busy",t("답변 정리 중…")],
    [10,"answer",t("그래서 결제 전에 장바구니에서 배송비를 보여 주기로 했어요. 새 앱에서도 주문 금액 옆에 표시할게요.")],
  ];
  const shortTitle = title.slice(0, locale === "ko" ? 5 : 10) + "…";
  return [
    [0.5,"input",demo.prompt,5.7],
    [6.3,"tool",demo.prompt.includes("setup.ko.md") ? "Read(setup.ko.md)" : "Read(setup.md)"],
    [6.6,"tool","Bash(crowdians --version)"],
    [6.9,"answer",t("CLI를 설치하고 이 프로젝트에 Claude Code 기록 훅을 켤까요?")],
    [7.6,"input",t("응, 설치하고 로컬에 기록해 줘."),1.6],
    [9.4,"tool","Bash(npm install -g @crowdians/cli)"],
    [9.6,"busy",t("설치 중")],
    [11,"result","added 1 package in 2s"],
    [12,"tool","Bash(crowdians init --agent claude)"],
    [13,"result","Automatic recording hooks · Claude Code"],
    [14.3,"tool","Bash(crowdians doctor --check-write --json)"],
    [15,"result",'{ "indexWritable": true }'],
    [16,"answer",t("로그인 없이 이 프로젝트의 .crowdians 폴더에 기록할 수 있어요.")],
    [19.5,"input",t("결제 직전에 많이 이탈해."),1.6],
    [21.3,"answer",t("배송비는 언제 보이나요?")],
    [22.2,"input",t("결제할 때야 보여. 8명 중 5명이 얘기했어."),2.3],
    [24.8,"answer",t("장바구니에서 예상 배송비를 보여 주면 어때요?")],
    [26,"input",t("배송비를 장바구니에서 미리 보여 주자"),2.3],
    [28.6,"answer",t("좋아요. 이 결정을 기록할게요.")],
    [29.5,"tool",t("Stop hook · 정리 요청")],
    [30.3,"answer",t("후보 미리보기") + "\n" + title],
    [31.4,"answer",t("사용자는 결제 전 예상 배송비를 보여 주기로 했다.")],
    [32.2,"busy",t("정리 중…")],
    [33.6,"tool",'Bash(crowdians save "' + title + '" < note.md)'],
    [34.7,"result","Draft saved · bfd6a03b…\nRevision · …"],
    [35.4,"tool","Bash(crowdians list --unsent)"],
    [36.2,"result","ID        Title        Status  Saved\nbfd6a03b  " + shortTitle + "  Unsent  just now"],
    [37.4,"done",t("아직 이 기기에만 저장됐어요. submit하면 검토함으로 가요.")],
  ];
}

export function Terminal(demo: Demo) {
  const { t, locale } = useLocale();
  const terminal = useRef<HTMLElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const search = !!demo.documentId;
  const duration = search ? 14 : 40;
  const loopStart = search ? 0 : conversation;
  const [seconds, setSeconds] = useState<number>(loopStart);
  const [from, setFrom] = useState<number>(loopStart);
  const [playing, setPlaying] = useState(false);
  const controls = useRef<{ toggle: () => void; seek: (chapter: number) => void }>({ toggle() {}, seek() {} });
  const { prompt, documentId } = demo;
  const lines = useMemo(() => script(locale, documentId !== undefined ? { documentId } : { prompt: prompt ?? "" }), [locale, prompt, documentId]);
  const index = lines.findLastIndex(([at]) => seconds >= at);
  const current = lines[index];
  const typing = current?.[1] === "input" && seconds < current[0] + (current[3] ?? 0);
  const input = typing ? current[2].slice(0,Math.floor(current[2].length * (seconds-current[0]) / current[3]!)) : "";
  const visibleLines = lines.filter(([at,kind],i) =>
    at >= from && (i < index ? kind !== "busy" : i === index && !typing));

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let paused = motion.matches;
    let visible = false;
    let elapsed = (paused ? duration-1 : loopStart)*1000;
    let timer: number | undefined;
    let start = 0;
    function run() {
      if (performance.now() - start >= duration*1000) {
        start = performance.now() - loopStart*1000;
        setFrom(loopStart);
      }
      setSeconds((performance.now() - start)/1000);
      timer = window.setTimeout(run,60);
    }
    function stop() {
      if (timer === undefined) return;
      elapsed = performance.now() - start;
      window.clearTimeout(timer);
      timer = undefined;
    }
    function update() {
      const active = visible && !paused && !document.hidden;
      if (active && timer === undefined) {
        start = performance.now() - elapsed;
        run();
      } else if (!active) stop();
      setPlaying(active);
    }
    function seek(chapter: number) {
      const at = chapters[chapter]!.at;
      const still = motion.matches && paused;
      stop();
      // 동작 줄이기에서는 재생하지 않고 해당 단계의 마지막 장면을 보여 준다.
      elapsed = still ? (chapters[chapter+1]?.at ?? duration)*1000 - 100 : at*1000;
      setFrom(Math.min(at,loopStart));
      setSeconds(elapsed/1000);
      if (!still) paused = false;
      update();
    }
    function preference() {
      paused = motion.matches;
      update();
      if (paused) {
        elapsed = (duration-1)*1000;
        setSeconds(duration-1);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = (entry?.intersectionRatio ?? 0) >= .4;
      update();
    }, {threshold:.4});
    observer.observe(terminal.current!);
    controls.current = { toggle() { paused = !paused; update(); }, seek };
    preference();
    motion.addEventListener("change",preference);
    document.addEventListener("visibilitychange",update);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      motion.removeEventListener("change",preference);
      document.removeEventListener("visibilitychange",update);
    };
  }, [duration, loopStart]);

  useEffect(() => {
    const node = history.current!;
    const resize = new ResizeObserver(() => node.scrollTo(0,node.scrollHeight));
    resize.observe(node);
    resize.observe(node.firstElementChild!);
    return () => resize.disconnect();
  }, []);

  const name = search ? "Codex  /store-mobile" : "Claude Code";
  return <figure className={s.window} ref={terminal} data-playing={playing} data-search={search}>
    <figcaption>{name}
      <button type="button" onClick={() => controls.current.toggle()} aria-label={name + " · " + t(playing ? "일시정지" : "재생")}>
        {playing ? "Ⅱ" : "▶"}
      </button>
    </figcaption>
    {!search && <div className={s.chapters}>
      <DemoSteps label={name} onSelect={chapter => controls.current.seek(chapter)} steps={chapters.map(({name: chapter,at},i) => {
        const end = chapters[i+1]?.at ?? duration;
        return { label: t(chapter), progress: Math.min(1,Math.max(0,(seconds-at)/(end-at))) };
      })} />
    </div>}
    <div className={s.log} ref={history} aria-hidden="true">
      <div>
        {!search && <div className={s.intro}><span>v2.1.345</span>Claude Code<br/><br/>{t("다시 오신 것을 환영합니다!")}<br/>/store<br/><br/>{from === 0 ? t("설치 프롬프트를 붙여넣고 Enter를 누르세요.") : "Repository · " + t("스토어 개편")}</div>}
        {visibleLines.map(([at,kind,text]) => <div key={at} className={s[kind]}>{text}</div>)}
      </div>
    </div>
    <div className={s.prompt} aria-hidden="true">{input}<i /></div>
  </figure>;
}
