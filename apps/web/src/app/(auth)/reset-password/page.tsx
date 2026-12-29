import { pageTitle } from "@/i18n/server";
import { notFound } from "next/navigation";
import { emailAuthEnabled } from "@/features/auth/config";
import { ResetPasswordForm } from "@/features/auth/components/ResetPasswordForm/ResetPasswordForm";

export const generateMetadata = () => pageTitle("비밀번호 재설정 · Crowdians");


export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!emailAuthEnabled) notFound();
  return <ResetPasswordForm nextPath={(await searchParams).next} />;
}
