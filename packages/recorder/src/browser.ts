import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";

const SYSTEM_BROWSERS = [
  process.env.ROLLTAPE_CHROME,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((entry): entry is string => Boolean(entry));

export async function launchBrowser(headless: boolean): Promise<Browser> {
  const args = ["--disable-dev-shm-usage", "--hide-scrollbars", "--force-color-profile=srgb"];
  const explicit = process.env.ROLLTAPE_CHROME;
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`ROLLTAPE_CHROME does not exist: ${explicit}`);
    return chromium.launch({ headless, executablePath: explicit, args });
  }

  try {
    return await chromium.launch({ headless, args });
  } catch {
    for (const executablePath of SYSTEM_BROWSERS) {
      if (!existsSync(executablePath)) continue;
      try {
        return await chromium.launch({ headless, executablePath, args });
      } catch {
        continue;
      }
    }
  }

  throw new Error(
    "Could not launch a browser. Install Playwright Chromium with `pnpm exec playwright install chromium`, or set ROLLTAPE_CHROME to a Chrome binary.",
  );
}

const LOCALE_REGION: Record<string, string> = {
  en: "en-US",
  bn: "bn-BD",
  ja: "ja-JP",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  pt: "pt-BR",
  zh: "zh-CN",
  ko: "ko-KR",
  hi: "hi-IN",
  ar: "ar-SA",
};

export function playwrightLocale(locale: string): string {
  if (locale.includes("-")) return locale;
  return LOCALE_REGION[locale.toLowerCase()] ?? locale;
}
