// 이메일 가입·로그인은 시안의 기본 화면이다. 문제가 생겼을 때만 NEXT_PUBLIC_EMAIL_AUTH_ENABLED=false로 끈다.
export const emailAuthEnabled = process.env.NEXT_PUBLIC_EMAIL_AUTH_ENABLED !== "false";
