// Long-running autoplay soak test: watches for console errors and reports frame/DOM stats.
import { chromium } from 'playwright-core';
const [query = '?level=3&autoplay=1&speed=4', secs = '90'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:4173/' + query);
for (let i = 0; i < Number(secs) / 10; i++) {
  await page.waitForTimeout(10000);
  console.log(JSON.stringify(await page.evaluate(() => { const s = __game.sim; return { t: Math.round(s.time), wave: s.wavesStarted, cleared: s.wavesCleared, lives: s.lives, money: Math.round(s.money), towers: s.towers.length, enemies: s.enemies.length, kills: s.kills, dom: document.querySelectorAll('*').length, phase: s.phase }; })));
}
await page.screenshot({ path: 'shots/soak.png' });
console.log('errors:', errs.length, errs.slice(0, 3));
await browser.close();
