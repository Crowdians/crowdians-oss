import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { toBirthDate } from "../../model/birth-date";
import { ProfileFormFields } from "./ProfileFormFields";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko"), locale: "ko" }) };
});

function render(initial?: Parameters<typeof ProfileFormFields>[0]["initial"]) {
  return renderToStaticMarkup(createElement(ProfileFormFields, { title: "Profile", initial, disabled: false, onSubmit: vi.fn(), actions: () => null }));
}

it("explains why the date of birth is required before any input", () => {
  const html = render();
  expect(html).toContain("(필수)");
  expect(html).toContain('aria-describedby="birth-note"');
  expect(html).toContain("만 14세 이상인지 확인하는 데만 사용하며, 다른 사람에게 공개되지 않아요.");
});

it("fills in a saved profile", () => {
  const html = render({ nickname: "Sam", birthDate: "2000-01-20", occupations: ["design"], photoSrc: "/api/users/me/profile/image?v=1" });
  expect(html).toContain('value="Sam"');
  expect(html).toContain("2000");
  expect(html).toContain('value="20"');
  expect(html).toContain("/api/users/me/profile/image?v=1");
  expect(html).toContain("사진 변경");
});

it("formats the date of birth for the API", () => {
  expect(toBirthDate({ year: 2000, month: 1, day: 2 })).toBe("2000-01-02");
});

it("keeps account analytics out of signup", () => {
  expect(render()).not.toContain("서비스 이용 분석");
});
