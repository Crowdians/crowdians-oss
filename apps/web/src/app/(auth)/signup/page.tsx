import { approvalReturn, withApprovalReturn } from "@/lib/session-path";
import { pageTitle } from "@/i18n/server";
import { redirect } from "next/navigation";
import { emailAuthEnabled } from "@/features/auth/config";
import { SignUpForm } from "@/features/auth/components/SignUpForm/SignUpForm";

export const generateMetadata = () => pageTitle("회원가입 · Crowdians");


// 이메일 가입을 쓰지 않는 동안 OAuth 로그인 화면으로 보낸다.
export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = approvalReturn((await searchParams).next);
  if (!emailAuthEnabled) redirect(withApprovalReturn("/login", next));
  return <SignUpForm nextPath={next} />;
}
