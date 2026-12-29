import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { loadConsent } from "./api";
import { noticeReady } from "./notice";

// The server independently checks the latest choices and the event timestamp.
export function useAccountAnalytics() {
  const { id } = useSession();
  const { data } = useQuery({
    queryKey: ["analytics-consent", id], queryFn: loadConsent, enabled: noticeReady,
    gcTime: 0, staleTime: 30_000, retry: false,
  });
  return Boolean(noticeReady && data?.collection && data.transfer);
}
