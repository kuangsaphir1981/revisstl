/* 诊断：遍历 QCM 题库，检查每题选项是否可点击、是否出现反馈 */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
try { module.paths.push('C:/Users/kawai/AppData/Local/npm-cache/_npx/0b9ff77863cb6e9f/node_modules'); } catch {}
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const exe = 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'index.html';
      if (rel.startsWith('api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ sync: { state: 'done' } }));
        return;
      }
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(full));
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

(async () => {
  const { srv, base } = await serve();
  const BASE = process.env.QUIZ_URL || base;
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.click('[data-view="quiz"]');

  // 逐题遍历，覆盖所有题目（分批，每批 50 题）
  let tested = 0;
  const failures = [];
  for (let batch = 0; batch < 9; batch++) {
    await page.selectOption('#quiz-limit', '50');
    await page.click('[data-action="start-filtered"]');
    await page.waitForSelector('.options .option');
    for (let i = 0; i < 50; i++) {
      const prompt = await page.textContent('#quiz-run h2');
      const optCount = await page.locator('.options .option').count();
      if (optCount < 4) { failures.push({ prompt, reason: 'options=' + optCount }); break; }
      const idx = i % 4;
      await page.locator('.options .option').nth(idx).click();
      const hasFeedback = await page.locator('#quiz-run .feedback, #quiz-run .option.correct').count();
      if (!hasFeedback) {
        failures.push({ prompt, reason: 'no feedback after click option ' + (idx + 1), errors: [...errors] });
        break;
      }
      tested++;
      const next = page.locator('[data-action="next-question"]');
      if (await next.count()) await next.click();
      else break; // 批次结束（进入 bilan）
    }
    if (failures.length) break;
    await page.click('[data-action="quit-session"]');
    await page.waitForSelector('#quiz-setup:not([hidden])');
  }
  // 键盘 1–4 答题（README 承诺）
  await page.selectOption('#quiz-limit', '5');
  await page.click('[data-action="start-filtered"]');
  await page.waitForSelector('.options .option');
  await page.keyboard.press('3');
  assert.ok(await page.locator('#quiz-run .feedback').count(), 'keyboard 3 did not answer');
  console.log('PASS keyboard 1-4 answer');

  console.log('tested:', tested, 'failures:', failures.length);
  if (failures.length) console.log('FIRST FAILURE:', JSON.stringify(failures[0], null, 2));
  if (errors.length) console.log('ERRORS:', errors.slice(0, 10));
  await browser.close();
  srv.close();
  assert.equal(failures.length, 0, 'some QCM options did not respond');
  assert.equal(errors.length, 0, 'page errors: ' + errors.join('; '));
})().catch((e) => { console.error(e); process.exit(1); });
