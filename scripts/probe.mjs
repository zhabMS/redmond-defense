import { chromium } from 'playwright-core';
const [query = '?level=1', js = '1', wait = '3000'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:4173/' + query);
await page.waitForTimeout(Number(wait));
console.log(JSON.stringify(await page.evaluate(js)));
await browser.close();
