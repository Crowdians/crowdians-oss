import { pageTitle } from "@/i18n/server";
import { notFound } from "next/navigation";
import type { VerifyPurpose } from "@/features/auth/api";
import { VerifyEmailForm } from "@/features/auth/components/VerifyEmailForm/VerifyEmailForm";
import { emailAuthEnabled } from "@/features/auth/config";

export const generateMetadata = () => pageTitle("이메일 인증 · Crowdians");


type SearchParams = { next?: string; email?: string; purpose?: string; exp?: string; rs?: string };
const asTime = (value: string | undefined) => (value && /^\d{10,16}$/.test(value) ? Number(value) : 0);

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (!emailAuthEnabled) notFound();
  const { email = "", purpose, exp, rs, next } = await searchParams;
  const verifyPurpose: VerifyPurpose = purpose === "password-reset" ? "password-reset" : "signup";
  return <VerifyEmailForm nextPath={next} email={email} purpose={verifyPurpose} expiresAt={asTime(exp)} resendAt={asTime(rs)} />;
}
