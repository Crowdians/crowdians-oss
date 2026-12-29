import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { translator } from "@/i18n/messages";
import { AppError } from "@/lib/http/app-error";
import { useRepository } from "./use-repository";

const get = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ repositoryApi: { get } }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko") }) }));
vi.mock("next/link", () => ({ __esModule: true, default: "a" }));
vi.mock("next/image", () => ({ __esModule: true, default: () => null }));

function Repository() {
  const result = useRepository("linked");
  if (result.isError) return <QueryError resource="repository" error={result.error} retry={result.refetch} />;
  return result.data?.name;
}

it("다른 계정의 저장소 링크가 404이면 재시도 없이 계정과 삭제 가능성을 안내한다", async () => {
  get.mockRejectedValue(new AppError(404, "missing", ""));
  const client = new QueryClient();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(<QueryClientProvider client={client}><Repository /></QueryClientProvider>);
    await expect.poll(() => host.textContent).toContain("저장소를 만든 계정");
    expect(host.textContent).toContain("삭제");
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("linked");
  } finally {
    root.unmount();
    client.clear();
    host.remove();
  }
});
