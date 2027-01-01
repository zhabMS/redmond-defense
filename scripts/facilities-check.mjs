// In-browser check that cafe boosts nearby towers and the hospital heals, using the real UI panel to activate.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto((process.env.BASE || 'http://localhost:4173/') + '?level=2');
await page.waitForTimeout(6000);
const res = {};
const tower = await page.evaluate(() => {
  const g = window.__game, sim = g.sim; sim.money = 2000;
  const cafe = sim.facilities.find((f) => f.kind === 'cafe');
  for (let a = 0; a < 40; a++) { const x = cafe.x + Math.cos(a) * 25, z = cafe.z + Math.sin(a) * 25; const r = sim.place('pulse', x, z); if (r.ok) return { id: r.tower.id, cafe: cafe.id, name: cafe.name }; }
});
res.placed = !!tower;
const before = await page.evaluate((t) => window.__game.sim.towers.find((q) => q.id === t.id).rateMult, tower);
await page.evaluate((t) => { window.__game.S.selFac = t.cafe; }, tower);
await page.waitForTimeout(600);
const btn = page.locator('#b-act');
res.cafePanel = await page.locator('#panel').innerText().catch(() => '');
if (await btn.count()) await btn.click();
await page.waitForTimeout(800);
const after = await page.evaluate((t) => window.__game.sim.towers.find((q) => q.id === t.id).rateMult, tower);
res.cafeRate = [before, after];
// hospital
const h = await page.evaluate(() => { const g = window.__game, sim = g.sim; const f = sim.facilities.find((q) => q.kind === 'hospital'); if (!f) return null; sim.lives = sim.maxLives - 5; g.S.selFac = f.id; return { id: f.id, kind: f.kind, name: f.name, lives: sim.lives }; });
res.hospital = h;
if (h) {
  await page.waitForTimeout(600);
  if (await page.locator('#b-act').count()) await page.locator('#b-act').click();
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 20 * 25; i++) g.sim.update(g.SIM_DT); });
  res.hospitalLives = await page.evaluate(() => window.__game.sim.lives);
}
console.log(JSON.stringify(res, null, 1));
await browser.close();
