// Renders the home-screen icon (emoji on a gradient) with headless Chrome -> public/icon-*.png
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
for (const size of [180, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0"><div style="width:${size}px;height:${size}px;background:linear-gradient(160deg,#60a5fa,#2563eb 60%,#1e3a8a);display:flex;align-items:center;justify-content:center;flex-direction:column;font-family:'Segoe UI Emoji','Apple Color Emoji',sans-serif"><div style="font-size:${size * 0.52}px;line-height:1">🏙️</div><div style="font-size:${size * 0.2}px;line-height:1;margin-top:${size * 0.02}px">🔫</div></div></body>`);
  await page.screenshot({ path: `public/icon-${size}.png` });
  await page.close();
}
await browser.close();
