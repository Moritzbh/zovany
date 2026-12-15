import { existsSync } from "node:fs";
import puppeteerCore from "puppeteer-core";
const DEFAULT_VIEWPORT = { width: 1280, height: 720 };

export async function launchBrowser() {
  const executablePath = LOCAL_CHROME_PATHS.find(p => existsSync(p));
  if(!executablePath) throw Error("Install Chrome locally to use PDF exports.");
  return puppeteerCore.launch({headless:true,defaultViewport:DEFAULT_VIEWPORT,executablePath});
}

const LOCAL_CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];
