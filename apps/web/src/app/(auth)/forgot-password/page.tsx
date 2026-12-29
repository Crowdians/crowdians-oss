import { pageTitle } from "@/i18n/server";
import { notFound } from "next/navigation";
import { emailAuthEnabled } from "@/features/auth/config";
import { ForgotPasswordForm } from "@/features/auth/components/ForgotPasswordForm/ForgotPasswordForm";

export const generateMetadata = () => pageTitle("비밀번호 찾기 · Crowdians");


export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!emailAuthEnabled) notFound();
  return <ForgotPasswordForm nextPath={(await searchParams).next} />;
}
