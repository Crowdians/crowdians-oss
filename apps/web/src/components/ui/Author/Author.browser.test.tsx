import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import select from "../Select/Select.module.scss";
import { AuthorFilter } from "./Author";

vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko") }) }));
vi.mock("next/image", () => ({ default: () => null }));

it("공통 Select 스타일이 나중에 적용돼도 작성자 필터가 패널 너비를 채운다", async () => {
  const host = document.createElement("div");
  host.style.width = "221px";
  const lateStyle = document.createElement("style");
  lateStyle.textContent = `.${select.root} { display: inline-block; }`;
  document.head.append(lateStyle);
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(<AuthorFilter wide value="" onChange={() => {}} />);
    await expect.poll(() => host.querySelector("button")?.offsetWidth).toBe(229);
  } finally {
    root.unmount();
    host.remove();
    lateStyle.remove();
  }
});
