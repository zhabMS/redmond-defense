// Safari-engine (WebKit) smoke test with iPhone emulation: node scripts/webkit.mjs [url] [out.png]
import { webkit, devices } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/?level=1';
const out = process.argv[3] || 'shots/webkit-iphone.png';
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
await page.goto(url);
await page.waitForTimeout(8000);
await page.screenshot({ path: out });
console.log(await page.evaluate(() => JSON.stringify({ ok: !!window.__game, gl: !!document.createElement('canvas').getContext('webgl2'), dpr: devicePixelRatio, w: innerWidth, h: innerHeight })));
console.log(logs.slice(0, 15).join('\n'));
await browser.close();
