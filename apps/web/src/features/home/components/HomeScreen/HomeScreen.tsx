"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { Button } from "@/components/ui/Button/Button";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { messages } from "@/constants/messages";
import { useSession } from "@/features/session/SessionProvider";
import { useHome } from "../../hooks/use-home";
import type { Home } from "../../model/types";
import { ActivitySection } from "../ActivitySection/ActivitySection";
import { RecentSection } from "../RecentSection/RecentSection";
import { ReviewSection } from "../ReviewSection/ReviewSection";
import { StatCards } from "../StatCards/StatCards";
import styles from "./HomeScreen.module.scss";

function HomeContent({ home, loadedAt }: { home: Home; loadedAt: number }) {
  return (
    <>
      <StatCards home={home} now={loadedAt} />
      <div className={styles.columns}>
        <ReviewSection submissions={home.submissions} />
        <RecentSection documents={home.recentDocuments} />
      </div>
      <div className={styles.activity}><ActivitySection activity={home.activity} /></div>
    </>
  );
}

export function HomeScreen() {
  const { t: msg } = useLocale();
  const user = useSession();
  const home = useHome();
  const create = useCreateDialog();
  return (
    <>
      <PageBar items={[{ label: msg("홈") }]} />
      <div className={styles.titles}>
        <h1 className={styles.greeting}>{msg("{0}님, 안녕하세요", user.displayName)}</h1>
        {home.data?.repositoryCount === 0 ? <>
          <p className={styles.subtitle}>{msg("첫 저장소를 만들고 문서와 작업 기록을 모아 보세요.")}</p>
          <Button className={styles.start} aria-haspopup="dialog" onClick={() => create.open("repository")}>{msg("첫 저장소 만들기")}</Button>
        </> : <>
          <p className={styles.subtitle}>{msg("이곳에서 최근 활동 내역들을 확인할 수 있어요")}</p>
          {home.data && !home.data.recentDocuments.length &&
            <Button className={styles.start} aria-haspopup="dialog" onClick={() => create.open("document")}>{msg("첫 문서 만들기")}</Button>}
        </>}
      </div>
      {home.isPending && <Skeleton label={msg("홈을 불러오는 중")} />}
      {home.isError && (
        <QueryError title={msg(messages.home.loadFailed)} error={home.error} retry={() => home.refetch()} />
      )}
      {home.isSuccess && <HomeContent home={home.data} loadedAt={home.dataUpdatedAt} />}
    </>
  );
}
