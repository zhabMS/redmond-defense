// Quick screenshot helper: node scripts/shot.mjs "<query>" out.png [waitMs] [WxH] [mobile]
import { chromium } from 'playwright-core';
const [query = '', out = 'shots/shot.png', wait = '4000', size = '1280x800', mobile = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const base = process.env.BASE || 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' } : { viewport: { width: w, height: h } });
const page = await ctx.newPage();
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[console]', m.type(), m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(base + query);
await page.waitForTimeout(Number(wait));
if (process.env.EVAL) { await page.evaluate(process.env.EVAL); await page.waitForTimeout(Number(process.env.EVAL_WAIT || 1500)); }
await page.screenshot({ path: out });
await browser.close();
