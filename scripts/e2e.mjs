// Headless browser check: loads the built game, plays real clicks/taps, starts a wave, saves screenshots to shots/.
// Usage: npm run build && npm run e2e      (env CHROME=<path to chrome/edge> if it is not auto-detected)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!CHROME) { console.error('No Chrome/Edge found. Set CHROME=<path>.'); process.exit(2); }
mkdirSync('shots', { recursive: true });
const PORT = 4179;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

async function waitFor(fn, ms = 60000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(250); } return false; }

async function run() {
  const url = `http://localhost:${PORT}/`;
  await waitFor(async () => (await fetch(url)).ok, 15000);
  const browser = await chromium.launch({ executablePath: CHROME, args: ARGS });
  try {
    for (const mobile of [false, true]) {
      const tag = mobile ? 'mobile' : 'desktop';
      const ctx = await browser.newContext(mobile
        ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }
        : { viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(url);
      check(await waitFor(async () => page.evaluate(() => !document.getElementById('menu').classList.contains('hidden') && !!window.__game)), `${tag}: menu loads with the real map`);
      check((await page.locator('#menu a[href*="openstreetmap"]').count()) > 0 && (await page.locator('#attrib').count()) === 1, `${tag}: OpenStreetMap attribution is shown`);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `shots/e2e-${tag}-1-menu.png` });
      await page.locator('#levels .lvl').first().click();
      check(await waitFor(async () => page.evaluate(() => !!window.__game.sim && !document.getElementById('hud').classList.contains('hidden'))), `${tag}: level 1 starts`);
      await page.evaluate(() => { const v = window.__game.view; v.flight = null; });
      // find a legal spot beside a lane and centre the camera on it
      const spot = await page.evaluate(() => {
        const g = window.__game; const sim = g.sim; const l = sim.level.lanes[1];
        for (let d = 250; d < l.path.length; d += 7) { const p = l.path.at(d); for (const o of [13, -13, 17, -17]) if (sim.canPlace(p.x + o, p.z).ok && sim.canPlace(p.x + o + 12, p.z + 2).ok) { g.view.snapCamera(p.x, p.z, 170, 0.4); return { x: p.x + o, z: p.z, x2: p.x + o + 12, z2: p.z + 2 }; } }
      });
      check(!!spot, `${tag}: found a build spot`);
      await page.waitForTimeout(700);
      const money0 = await page.evaluate(() => window.__game.sim.money);
      await page.locator('.card').nth(0).click();
      await page.evaluate((s) => { const v = window.__game.view; v.flight = null; v.snapCamera(s.x - 13, s.z, 170, 0.4); }, spot);
      await page.waitForTimeout(400);
      const px = await page.evaluate((s) => window.__game.view.project(s.x, 0, s.z), spot);
      if (mobile) { await page.touchscreen.tap(px.x, px.y); await page.waitForTimeout(500); await page.screenshot({ path: `shots/e2e-${tag}-2-preview.png` }); await page.touchscreen.tap(px.x, px.y); }
      else { await page.mouse.move(px.x, px.y); await page.waitForTimeout(500); await page.screenshot({ path: `shots/e2e-${tag}-2-preview.png` }); await page.mouse.click(px.x, px.y); }
      await page.waitForTimeout(500);
      check(await page.evaluate(() => window.__game.sim.towers.length === 1), `${tag}: a tower is built by clicking the map`);
      check((await page.evaluate(() => window.__game.sim.money)) < money0, `${tag}: money was spent`);
      // second tower for a stronger opening
      await page.evaluate((s) => { window.__game.sim.place('pulse', s.x2, s.z2); }, spot);
      // start the wave with the real button
      await page.locator('#btn-wave').click();
      check(await waitFor(async () => page.evaluate(() => window.__game.sim.wavesStarted === 1)), `${tag}: Start wave works`);
      await page.evaluate(() => { window.__game.S.speed = 3; });
      check(await waitFor(async () => page.evaluate(() => window.__game.sim.enemies.length > 0), 30000), `${tag}: enemies spawn on the road`);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `shots/e2e-${tag}-3-wave.png` });
      // play a few waves with the scripted bot so we see real combat
      await page.evaluate(() => { const g = window.__game; g.sim.money += 1500; });
      const reached = await waitFor(async () => page.evaluate(() => { const s = window.__game.sim; if (s.wavesStarted < 2 && s.enemies.length === 0) s.startWave(); return s.kills >= 5; }), 90000);
      check(reached, `${tag}: towers destroy enemies (kills >= 5)`);
      await page.screenshot({ path: `shots/e2e-${tag}-4-combat.png` });
      // facility panel: tap the nearest cafe icon
      const fac = await page.evaluate(() => { const g = window.__game; const f = g.sim.facilities.find((q) => q.kind === 'cafe'); g.view.snapCamera(f.x, f.z, 150, 0.5); return { x: f.x, z: f.z, id: f.id }; });
      await page.waitForTimeout(500);
      const fp = await page.evaluate((f) => window.__game.view.project(f.x, 30, f.z), fac);
      if (mobile) await page.touchscreen.tap(fp.x, fp.y); else await page.mouse.click(fp.x, fp.y);
      await page.waitForTimeout(500);
      check((await page.locator('#panel').innerText()).includes('Caffeinated'), `${tag}: facility panel explains the coffee boost`);
      await page.screenshot({ path: `shots/e2e-${tag}-5-facility.png` });
      const act = page.locator('#b-act');
      if (await act.count()) { await act.click(); await page.waitForTimeout(400); check(await page.evaluate((id) => window.__game.sim.facilities.find((f) => f.id === id).active, fac.id), `${tag}: facility activates`); }
      await page.screenshot({ path: `shots/e2e-${tag}-6-active.png` });
      if (!mobile) {
        // tower panel: upgrade, retarget, sell
        const tw = await page.evaluate(() => { const g = window.__game; const t = g.sim.towers[0]; g.view.snapCamera(t.x, t.z, 140, 0.4); g.sim.money += 500; return { x: t.x, z: t.z, id: t.id }; });
        await page.waitForTimeout(600);
        const tp = await page.evaluate((t) => window.__game.view.project(t.x, 4, t.z), tw);
        await page.mouse.click(tp.x, tp.y);
        await page.waitForTimeout(400);
        check((await page.locator('#panel').innerText()).includes('Upgrade'), `${tag}: clicking a tower opens its panel`);
        await page.locator('#b-up').click(); await page.waitForTimeout(300);
        check(await page.evaluate((id) => window.__game.sim.towers.find((t) => t.id === id).level === 2, tw.id), `${tag}: upgrade button levels the tower up`);
        await page.locator('#b-mode').click(); await page.waitForTimeout(200);
        check(await page.evaluate((id) => window.__game.sim.towers.find((t) => t.id === id).mode !== 'first', tw.id), `${tag}: targeting mode cycles`);
        await page.screenshot({ path: `shots/e2e-${tag}-5b-tower.png` });
        const n0 = await page.evaluate(() => window.__game.sim.towers.length);
        await page.locator('#b-sell').click(); await page.waitForTimeout(300);
        check(await page.evaluate((n) => window.__game.sim.towers.length === n - 1, n0), `${tag}: sell removes the tower`);
        // fire station: activate and use the hydrant blast
        const fs = await page.evaluate(() => { const g = window.__game; const f = g.sim.facilities.find((q) => q.kind === 'fire'); g.sim.money += 400; g.view.snapCamera(f.x, f.z, 200, 0.4); return f.id; });
        await page.evaluate((id) => window.__game.sim.activate(id), fs);
        await page.waitForTimeout(600);
        check(await page.locator('#btn-hydrant').isVisible(), `${tag}: fire station unlocks the Hydrant Blast button`);
        await page.locator('#btn-hydrant').click();
        await page.mouse.click(640, 400); await page.waitForTimeout(300);
        check(await page.evaluate(() => window.__game.sim.hydrantCd > 30), `${tag}: hydrant blast fires and goes on cooldown`);
        // fast-forward a full scripted playthrough of level 1, then verify the win screen and saved progress
        await page.evaluate(() => { const g = window.__game; g.startedAt = 0; g.start(0); const bot = new g.Bot(g.sim, 1, 5); g.S.bot = null; g.S.speed = 1; g.sim.recordEvents = true; let n = 0; while (!g.sim.over && n++ < 40000) { bot.step(g.SIM_DT); g.sim.update(g.SIM_DT); g.sim.events.length = 0; } g.S.ended = true; g.S.endTimer = 0.05; });
        check(await waitFor(async () => page.evaluate(() => !document.getElementById('end').classList.contains('hidden')), 20000), `${tag}: end screen appears`);
        await page.screenshot({ path: `shots/e2e-${tag}-7-win.png` });
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('redmond-defense-v1') || '{}'));
        check(saved.unlocked === 2 && saved.best?.[1]?.score > 0, `${tag}: win is saved (level 2 unlocked, best score recorded)`);
        await page.locator('#btn-end-menu').click();
        await page.waitForTimeout(800);
        check((await page.locator('#levels .lvl.locked').count()) === 2, `${tag}: menu shows unlocked level 2`);
        await page.screenshot({ path: `shots/e2e-${tag}-8-menu-after.png` });
      }
      check(errors.length === 0, `${tag}: no console/page errors` + (errors.length ? ' -> ' + errors.slice(0, 3).join(' | ') : ''));
      await ctx.close();
    }
  } finally { await browser.close(); server.kill(); }
}
run().catch((e) => { console.error(e); fails.push(String(e)); }).finally(() => { server.kill(); console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL E2E CHECKS PASSED'); process.exit(fails.length ? 1 : 0); });
