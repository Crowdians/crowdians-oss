"use client";

import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import Link from "next/link";
import { createContext, useCallback, useContext, useState, type ReactNode, type RefCallback } from "react";
import { Toast } from "@/components/ui/Toast/Toast";
import { messages } from "@/constants/messages";
import { useUndoBatches } from "@/features/timeline/hooks/use-timeline";
import { useLocale } from "@/i18n/LocaleProvider";
import type { RegistrationNotice } from "../model/registration";

const SlotContext = createContext<((node: HTMLDivElement | null) => void) | null>(null);
export function useRegistrationSlot() {
  return useContext(SlotContext);
}

const AreaContext = createContext<RefCallback<HTMLElement> | undefined>(undefined);
/** 알림을 가운데에 맞출 본문 영역의 ref. 영역은 position이 있어야 하고, 겹쳐 있으면 가장 안쪽을 쓴다. */
export function useToastArea() {
  return useContext(AreaContext);
}

const RecentContext = createContext<readonly string[]>([]);
export function useRecentRegistrations() {
  return useContext(RecentContext);
}

type MessageNotice = { message: string; link?: { href: string; label: string } };
type Notice = RegistrationNotice | MessageNotice;

const NoticeContext = createContext<((notice: Notice | null) => void) | null>(null);

export function useRegistrationToast() {
  const notify = useContext(NoticeContext);
  if (!notify) throw new Error("RegistrationToastProvider is missing");
  return notify;
}

export function RegistrationToastProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [areas, setAreas] = useState<HTMLElement[]>([]);
  const addArea = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    setAreas(previous => [...previous, node]);
    return () => setAreas(previous => previous.filter(area => area !== node));
  }, []);
  const area = areas.find(outer => !areas.some(inner => inner !== outer && outer.contains(inner)));
  const target = slot ?? area;
  const inContent = !slot && !!area;
  const path = usePathname();
  const [recent, setRecent] = useState<RegistrationNotice | null>(null);
  const [previousPath, setPreviousPath] = useState(path);
  if (previousPath !== path) {
    setPreviousPath(path);
    if (recent && recent.href.split("?")[0] !== path) setRecent(null);
  }
  const undo = useUndoBatches();
  const [notice, setNotice] = useState<(Notice & { sequence: number }) | null>(null);
  const close = useCallback(() => setNotice(current => current === notice ? null : current), [notice]);
  const show = useCallback((next: Notice) => {
    setNotice(previous => ({ ...next, sequence: (previous?.sequence ?? 0) + 1 }));
  }, []);
  const notify = useCallback((next: Notice | null) => { if (next) show(next); }, [show]);

  function undoAll(registrationIds: string[]) {
    undo.mutate(registrationIds, { onSuccess: failed => {
      setRecent(null);
      show({ message: !failed ? t("등록을 되돌렸어요. 후보는 검토함에 있어요.")
        : failed === registrationIds.length ? t(messages.timeline.undoFailed)
        : t("일부만 되돌렸어요. 등록한 뒤 수정한 문서는 타임라인에서 확인해 주세요.") });
    } });
  }

  const toast = notice && ("message" in notice ? (
        <Toast key={notice.sequence} inContent={inContent} onClose={close}
          action={notice.link && <Link href={notice.link.href} onClick={close}>{notice.link.label}</Link>}>
          {notice.message}
        </Toast>
  ) : (
        <Toast key={notice.sequence} inContent={inContent} onClose={close} action={<>
          {notice.registrationIds && (
            <button type="button" disabled={undo.isPending} onClick={() => undoAll(notice.registrationIds!)}>{t("되돌리기")}</button>
          )}
          <Link href={notice.href} onClick={() => { setRecent(notice); close(); }}>
            {t("문서 보러가기")}
          </Link>
        </>}>
          {t("후보 {0}개를 등록했어요", notice.count)}
        </Toast>
  ));
  return (
    <NoticeContext.Provider value={notify}>
      <SlotContext.Provider value={setSlot}>
        <AreaContext.Provider value={addArea}>
          <RecentContext.Provider value={recent?.recent ?? []}>{children}</RecentContext.Provider>
        </AreaContext.Provider>
      </SlotContext.Provider>
      {target ? createPortal(toast, target) : toast}
    </NoticeContext.Provider>
  );
}
