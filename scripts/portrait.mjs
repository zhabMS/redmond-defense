// Portrait/landscape phone screenshots with a tower selected and a panel open.
import { chromium } from 'playwright-core';
const base = process.env.BASE || 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
for (const [name, w, h] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(base + '?level=2');
  await page.waitForTimeout(9000);
  await page.screenshot({ path: `shots/phone-${name}-start.png` });
  // build one tower on a free spot near a lane, then open its panel, and start a wave
  await page.evaluate(() => {
    const g = window.__game; const { sim, view } = g;
    const lane = sim.level.lanes[0]; const L = lane.path.length;
    for (let d = L * 0.8; d > 0; d -= 10) { const p = lane.path.at(d); for (const o of [[18, 0], [-18, 0], [0, 18], [0, -18]]) { const x = p.x + o[0], z = p.z + o[1]; if (sim.canPlace(x, z).ok) { sim.money = 999; const r = sim.place('pulse', x, z); window.__tp = g.view.project(x, 4, z); return; } } }
  });
  await page.waitForTimeout(1500);
  const tp = await page.evaluate(() => window.__tp);
  if (tp) await page.touchscreen.tap(tp.x, tp.y);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `shots/phone-${name}-panel.png` });
  await ctx.close();
}
await browser.close();
