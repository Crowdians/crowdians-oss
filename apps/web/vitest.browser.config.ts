import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import base from "./vitest.config";

declare module "vitest/browser" {
  interface BrowserCommands {
    tapButton(name: string): Promise<void>;
  }
}

export default defineConfig({
  resolve: base.resolve,
  css: { preprocessorOptions: { scss: { loadPaths: [fileURLToPath(new URL("./src/styles", import.meta.url))] } } },
  test: {
    include: ["src/**/*.browser.test.tsx"],
    css: true,
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      commands: {
        tapButton: ({ iframe }, name: string) => iframe.getByRole("button", { name, exact: true }).tap(),
      },
      instances: [
        { browser: "chromium", name: "desktop", viewport: { width: 1280, height: 900 },
          provider: playwright({ contextOptions: { reducedMotion: "reduce" } }) },
        { browser: "chromium", name: "touch", viewport: { width: 390, height: 844 },
          provider: playwright({ contextOptions: { hasTouch: true, reducedMotion: "reduce" } }) },
      ],
    },
  },
});
