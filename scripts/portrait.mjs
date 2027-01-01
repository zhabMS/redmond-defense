// Portrait/landscape phone screenshots: start, tower armed, tower selected, wave running, facility open.
import { chromium } from 'playwright-core';
const base = process.env.BASE || 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
for (const [name, w, h] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(base + '?level=1');
  await page.waitForTimeout(9000);
  await page.screenshot({ path: `shots/phone-${name}-start.png` });
  await page.locator('.card').nth(0).tap();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `shots/phone-${name}-armed.png` });
  // tap the suggested ghost twice to build
  const gp = await page.evaluate(() => { const g = window.__game; const s = g.S.ghost; return s ? g.view.project(s.x, 2, s.z) : null; });
  if (gp) { await page.touchscreen.tap(gp.x, gp.y); await page.waitForTimeout(600); await page.touchscreen.tap(gp.x, gp.y); }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `shots/phone-${name}-built.png` });
  await page.evaluate(() => { const g = window.__game; g.sim.money = 999; g.sim.startWave(); for (let i = 0; i < 20 * 22; i++) g.sim.update(g.SIM_DT); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `shots/phone-${name}-wave.png` });
  await ctx.close();
}
await browser.close();
