import "server-only";

// 서버 전용 설정. 값이 없으면 조용히 기본값을 쓰지 않고 실패한다.
export function serverConfig() {
  // Next inlines direct NEXT_PUBLIC_* references. The BFF uses the runtime
  // address, while the CLI setup guide needs the public URL at build time.
  const { NEXT_PUBLIC_API_BASE_URL: apiBase } = process.env;
  const internalSecret = process.env.INTERNAL_AUTH_EXCHANGE_SECRET;
  const authUrl = process.env.AUTH_URL;
  if (!apiBase || !internalSecret || !authUrl) throw new Error("Missing server auth configuration");
  return {
    apiBase,
    internalSecret,
    authUrl,
    appOrigin: new URL(authUrl).origin,
    secureCookies: process.env.NODE_ENV === "production" || authUrl.startsWith("https://"),
  };
}
