import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { CreateDialog } from "./CreateDialog";

const { push, guard, button } = vi.hoisted(() => ({
  push: vi.fn(),
  guard: vi.fn<(href: string, navigate: (href: string) => void) => void>(),
  button: vi.fn<(props: { children: string; onClick: () => void }) => null>(() => null),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useParams: () => ({ repositoryId: "current" }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/features/documents/model/use-unsaved-guard", () => ({ navigateWithGuard: guard }));
vi.mock("@/components/ui/Button/Button", () => ({ Button: button }));
vi.mock("../RepositoryCreateForm/RepositoryCreateForm", () => ({ RepositoryCreateForm: () => null }));
vi.mock("../../hooks/use-repositories", () => ({
  useRepositories: () => ({ data: [{ id: "other", name: "다른 저장소" }, { id: "current", name: "현재 저장소" }] }),
}));

beforeEach(() => { vi.clearAllMocks(); });

it.each([false, true])("새 문서 작성 화면으로 이동하기 전에 이탈 확인을 거친다 (허용 %s)", allowed => {
  guard.mockImplementation((href, navigate) => { if (allowed) navigate(href); });
  const html = renderToStaticMarkup(createElement(CreateDialog, { initialTab: "document", onClose: vi.fn() }));
  expect(html).toContain("현재 저장소");
  expect(html).not.toContain("문서 제목");
  const next = button.mock.calls.find(([props]) => props.children === "다음");
  expect(next).toBeDefined();
  next?.[0].onClick();
  const path = "/repositories/current/documents/new";
  expect(guard).toHaveBeenCalledWith(path, expect.any(Function));
  if (allowed) expect(push).toHaveBeenCalledWith(path);
  else expect(push).not.toHaveBeenCalled();
});
