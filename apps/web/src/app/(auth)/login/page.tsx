import { sessionPath } from "@/lib/session-path";
import { pageTitle } from "@/i18n/server";
import { messages } from "@/constants/messages";
import { emailAuthEnabled } from "@/features/auth/config";
import { LoginForm } from "@/features/auth/components/LoginForm/LoginForm";

export const generateMetadata = () => pageTitle("로그인 · Crowdians");


const OAUTH_ERRORS: Record<string, string> = {
  oauth_cancelled: messages.login.oauthCancelled,
  oauth_failed: messages.login.oauthFailed,
  login_failed: messages.login.oauthFailed,
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string | string[] }> }) {
  const { error, next } = await searchParams;
  return <LoginForm next={sessionPath(typeof next === "string" ? next : null)} emailEnabled={emailAuthEnabled} oauthError={error ? OAUTH_ERRORS[error] : undefined} />;
}
