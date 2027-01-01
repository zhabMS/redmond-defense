// Interactive playwright scenario for screenshots: builds a few towers via real clicks.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:4173/?level=1');
await page.waitForTimeout(2500);
// find a build spot near a lane through the sim API and click on it
const spot = await page.evaluate(() => { const g = (window).__game; const sim = g.sim; const l = sim.level.lanes[1]; for (let d = 300; d < l.path.length; d += 7) { const p = l.path.at(d); for (const o of [12, -12, 16, -16]) { if (sim.canPlace(p.x + o, p.z).ok) { g.view.snapCamera(p.x, p.z, 160, 0.4); return { x: p.x + o, z: p.z }; } } } });
console.log(spot);
await page.waitForTimeout(800);
await page.click('.card:nth-child(1)');
const pt = await page.evaluate((s) => { const v = (window).__game.view; const p = v.project(s.x, 0, s.z); return p; }, spot);
await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/play1.png' });
await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(600);
await page.screenshot({ path: 'shots/play2.png' });
await browser.close();
