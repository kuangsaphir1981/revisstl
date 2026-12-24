// Vérifie l'absence de débordement horizontal sur toutes les vues, desktop et bundle Android.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const VIEWS = ['dashboard', 'quiz', 'court', 'mistakes', 'fiches', 'cards', 'kb'];
const URLS = [
  'http://127.0.0.1:4173/',
  'file:///' + path.resolve(__dirname, '..', 'android', 'build', 'assets', 'public', 'index.html').replace(/\\/g, '/'),
];

(async () => {
  const exe = process.env.PLAYWRIGHT_CHROME || 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });
  let states = 0;
  for (const url of URLS) {
    for (const [w, h] of [[320, 720], [360, 800], [768, 1024], [1024, 768], [1280, 900]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url, { waitUntil: 'load' });
      for (const v of VIEWS) {
        await page.click(`[data-view="${v}"]`);
        await page.waitForTimeout(40);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 2, `${url} ${w}x${h} ${v}: horizontal overflow ${over}px`);
        states++;
      }
      assert.equal(errors.length, 0, `${url} ${w}x${h}: ${errors.join('; ')}`);
      await page.close();
    }
  }
  await browser.close();
  console.log(`OK ${states} responsive states, 0 overflow, 0 pageerror`);
})().catch((e) => { console.error(e); process.exit(1); });
