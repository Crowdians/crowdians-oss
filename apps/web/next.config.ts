import { isPublicSite } from "./src/app/public-site";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { generateSetup } from "./src/features/landing/setup/generate";
import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { globalNotFound: true },
  async headers() {
    const privatePaths = [
      "api", "login", "signup", "forgot-password", "verify-email", "reset-password",
      "home", "repositories", "documents", "search", "review", "onboarding", "cli", "mcp",
      "setup.md", "setup.ko.md",
      // Keep unfinished legal notices accessible without indexing them.
      "privacy", "terms", "ko/privacy", "ko/terms", "en/privacy", "en/terms",
    ];
    const indexable = isPublicSite();
    return (indexable ? privatePaths.map(path => `/${path}/:path*`) : ["/:path*"]).map(source => ({
      source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
  },
  async rewrites() {
    return {
      beforeFiles: ["ko", "en"].flatMap(locale => [
        {
          source: "/",
          has: [{ type: "header" as const, key: "x-landing-locale", value: locale }],
          destination: `/landing/${locale}`,
        },
        { source: `/${locale}/docs/:path*`, destination: "/docs/:path*" },
        { source: `/${locale}/terms`, destination: "/terms" },
        { source: `/${locale}/privacy`, destination: "/privacy" },
      ]),
      afterFiles: [],
      fallback: [],
    };
  },
  reactStrictMode: true,
  devIndicators: { position: "bottom-left" },
  // 상위 디렉터리의 lockfile을 루트로 오인하지 않도록 고정한다.
  turbopack: { root: path.resolve(__dirname) },
  sassOptions: { loadPaths: [path.resolve(__dirname, "src/styles")] },
};

export default function config(phase: string): NextConfig {
  if (phase !== PHASE_PRODUCTION_BUILD && phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig;
  return {
    ...nextConfig,
    env: {
      SETUP_ORIGIN: generateSetup(__dirname, process.env, {
        allowLocal: phase === PHASE_DEVELOPMENT_SERVER,
      }),
    },
  };
}
