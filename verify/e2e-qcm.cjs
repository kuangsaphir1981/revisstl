// End-to-end check for configurable QCM generation (desktop + injected offline bundle).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const fs = require('node:fs');
  const exe = process.env.PLAYWRIGHT_CHROME || 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });

  await page.click('[data-view="kb"]');
  await page.waitForSelector('#qcm-config-panel');
  const before = await page.textContent('#qcm-config-count');
  const expected = await page.evaluate(async () => {
    const r = await fetch('/api/qcm-config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ perChapter: 5, maxTotal: 1200 }),
    }).then((x) => x.json());
    return r.autoQuestions;
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-view="kb"]');
  await page.waitForSelector('#qcm-config-panel');
  await page.click('[data-qcm-preset="5"]');
  await page.click('[data-action="qcm-config-apply"]');
  await page.waitForFunction((n) => document.querySelector('#qcm-config-count')?.textContent.includes(`${n} QCM auto`), expected);
  const after = await page.textContent('#qcm-config-count');
  await page.click('[data-view="quiz"]');
  const subtitle = await page.textContent('#quiz-subtitle');
  const fullBundle = await page.evaluate(() => fetch('/api/bundle').then((r) => r.json()));
  const activeLevel = await page.evaluate(() => document.querySelector('#profile-select').value);
  const levelOf = (c) => String(c?.level || (String(c?.id || '').startsWith('6e-') ? '6e'
    : String(c?.id || '').startsWith('2nde-') ? '2nde' : 'terminale-stl'));
  const allowed = new Set(fullBundle.knowledge.chapters
    .filter((c) => levelOf(c) === activeLevel).map((c) => c.id));
  const levelAuto = fullBundle.autoQuestions.filter((q) => allowed.has(q.chapterId)).length;
  assert.ok(levelAuto > 0 && levelAuto < expected, `unexpected level auto QCM: ${levelAuto} / ${expected}`);
  assert.ok(subtitle.includes(`${levelAuto} questions corrigées`), `unexpected quiz subtitle: ${subtitle}`);
  assert.ok(!subtitle.includes(`${expected} QCM`), `global QCM count leaked into quiz subtitle: ${subtitle}`);
  assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
  console.log('PASS desktop QCM volume control:', before.trim(), '->', after.trim(), `(level ${activeLevel}: ${levelAuto} auto QCM)`);

  // Simule le bundle hors-ligne injecté par l'application Android.
  const bundle = {
    knowledge: fullBundle.knowledge, videos: fullBundle.videos,
    qcmConfig: { ...fullBundle.config, perChapter: 1, maxTotal: 1200 },
  };
  await page.evaluate((b) => localStorage.setItem('revisstl.bundle.v1', JSON.stringify(b)), bundle);
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-view="kb"]');
  await page.waitForSelector('#qcm-config-panel');
  const offline = await page.textContent('#qcm-config-count');
  const n = Number(offline.match(/(\d+) QCM auto/)?.[1]);
  assert.ok(n >= 90 && n < expected, `offline bundle not applied: ${offline}`);
  assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
  console.log('PASS offline bundle override:', offline.trim());

  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => fetch('/api/qcm-config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ perChapter: 3, maxTotal: 1200 }),
  }).then(() => new Promise((r) => setTimeout(r, 200))));
  await browser.close();
  console.log('OK 2 e2e QCM checks');
})().catch((e) => { console.error(e); process.exit(1); });
