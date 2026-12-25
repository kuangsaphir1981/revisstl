/* RévisFamille P1 — Playwright E2E: brand, profiles, isolation, XP and dialog. */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
try { module.paths.push('C:/Users/kawai/AppData/Local/npm-cache/_npx/0b9ff77863cb6e9f/node_modules'); } catch {}
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const exe = 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'index.html';
      if (rel.startsWith('api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ offline: false, sync: { state: 'done' }, stats: {} }));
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
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  // Seed a legacy single-profile state before first load
  await page.addInitScript(() => {
    if (!localStorage.getItem('revisbiochim.v1')) {
      localStorage.setItem('revisbiochim.v1', JSON.stringify({
        version: 1,
        answers: [{ questionId: 'q-adn-1', chapterId: 'svt-adn', choiceIndex: 0, correct: true, at: '2026-12-24T10:00:00Z' }],
        mistakes: { 'q-exp-1': { questionId: 'q-exp-1', chapterId: 'svt-expression', chosenIndex: 0, attempts: 1, status: 'open', createdAt: '', updatedAt: '' } },
        ficheReview: {}, prefs: { subject: 'all', chapterId: 'all' },
      }));
    }
  });

  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForSelector('#profile-select');
  assert.ok((await page.title()).includes('RévisFamille'), 'brand title');
  assert.equal(await page.locator('.brand-name').textContent(), 'RévisFamille');
  assert.equal(await page.locator('#profile-select option').count(), 3);
  assert.equal(await page.locator('#profile-select').inputValue(), 'terminale-stl', 'legacy student lands on own profile');
  assert.equal(await page.textContent('#nav-mistake-count'), '1', 'legacy mistake preserved');
  assert.ok((await page.textContent('#growth-panel')).includes('Apprenti'), 'growth panel visible');
  console.log('PASS 1 brand + legacy migration');

  // Switch to 6e: mistakes, XP and the 6e official catalogue are isolated
  await page.selectOption('#profile-select', '6e');
  assert.equal(await page.textContent('#nav-mistake-count'), '0', '6e has clean mistakes');
  assert.ok((await page.textContent('#growth-panel')).includes('6e · Collège'));
  assert.ok((await page.textContent('#dash-eyebrow')).includes('RévisFamille · 6e'));
  assert.equal(await page.locator('#all-chapters').isVisible(), true, '6e chapters visible');
  const sixChapters = await page.locator('#all-chapters .chapter-card h3').allTextContents();
  assert.ok(sixChapters.length >= 30, '6e should show all 12 subjects');
  assert.ok(sixChapters.some((t) => t.includes('Lire et comprendre un texte')), '6e French chapter present');
  assert.ok(!sixChapters.some((t) => /^S\d\.\d/.test(t)), 'no STL chapter leaked to 6e');
  assert.ok((await page.textContent('#dash-hero-text')).includes('12 disciplines'), '6e hero copy');
  assert.equal(await page.locator('.badge-medal.locked').count(), 6, 'locked badges clearly marked at 0 XP');
  await page.selectOption('#profile-select', '2nde');
  const undeChapters = await page.locator('#all-chapters .chapter-card h3').allTextContents();
  assert.ok(undeChapters.some((t) => t.includes('La poésie du XIXe')), '2nde French chapter present');
  assert.ok(!undeChapters.some((t) => /^S\d\.\d/.test(t)), 'no STL chapter leaked to 2nde');
  await page.selectOption('#profile-select', 'terminale-stl');
  assert.equal(await page.textContent('#nav-mistake-count'), '1', 'legacy mistake restored');
  assert.equal(await page.locator('#all-chapters').isVisible(), true, 'STL chapters visible for terminale-stl');
  console.log('PASS 2 profile isolation + P2 grade catalogues');

  // Answer a QCM on active profile → XP and badge awarded
  await page.click('[data-view="quiz"]');
  await page.click('[data-action="start-filtered"]');
  await page.waitForSelector('.options .option');
  await page.locator('.options .option').first().click();
  await page.waitForSelector('#quiz-run .feedback, #quiz-run .option.correct');
  const xpText = await page.textContent('.profile-xp');
  assert.match(xpText, /[1-9]\d* XP/, 'XP awarded after answer: ' + xpText);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('revisstl.progress.terminale-stl') || '{}'));
  assert.ok(stored.xp > 0);
  assert.ok(stored.badges.includes('first-steps'), 'first-steps badge earned');
  await page.click('[data-action="quit-session"]');
  const stlMistakesBefore = await page.textContent('#nav-mistake-count');
  console.log('PASS 3 XP + badge from QCM');

  // P2: grade-scoped QCM pool and level-aware YouTube remediation
  await page.selectOption('#profile-select', '6e');
  await page.click('[data-view="quiz"]');
  const sixPool = await page.textContent('#quiz-pool-note');
  assert.match(sixPool, /204 questions/, '6e QCM pool is grade-scoped: ' + sixPool);
  const chips6 = await page.locator('[data-quiz-track]').allTextContents();
  assert.ok(chips6.includes('Mathématiques') && chips6.includes('Français') && chips6.includes('EPS'), '6e subject chips');
  assert.ok(!chips6.some((t) => t.includes('STL · S')), 'no STL track chip on 6e');
  await page.click('[data-action="start-filtered"]');
  await page.waitForSelector('.options .option');
  await page.locator('.options .option').first().click();
  await page.waitForSelector('.video-help', { timeout: 3000 }).catch(() => {});
  const videoBlock = await page.locator('.video-help').count()
    ? await page.locator('.video-help').first().innerHTML() : '';
  if (videoBlock) assert.match(videoBlock, /6e%20coll%C3%A8ge|6e collège/, '6e YouTube query');
  const sixProgress = await page.evaluate(() => JSON.parse(localStorage.getItem('revisstl.progress.6e') || '{}'));
  assert.ok(sixProgress.xp > 0, '6e XP recorded separately');
  await page.click('[data-action="quit-session"]');
  await page.selectOption('#profile-select', 'terminale-stl');
  assert.equal(await page.textContent('#nav-mistake-count'), stlMistakesBefore, 'STL mistakes untouched by 6e QCM');
  console.log('PASS 3b P2 grade-scoped QCM + remediation');

  // Profile manager: create, switch, edit, custom level, delete
  await page.click('[data-action="manage-profiles"]');
  await page.waitForSelector('#profile-dialog[open]');
  await page.fill('#custom-level-name', '1re STI2D');
  await page.click('[data-action="add-level"]');
  assert.ok((await page.locator('#profile-level option').allTextContents()).some((t) => t.includes('1re STI2D')));
  await page.fill('#profile-name', 'Camille');
  await page.selectOption('#profile-level', '1re');
  await page.fill('#profile-qcm', '5');
  await page.click('#profile-submit');
  assert.equal(await page.locator('#profile-select option').count(), 4);
  assert.equal(await page.locator('#profile-select').inputValue(), 'terminale-stl', 'creating does not steal active profile');
  await page.selectOption('#profile-select', 'camille');
  assert.equal(await page.textContent('#nav-mistake-count'), '0');
  assert.ok((await page.textContent('#growth-panel')).includes('Camille'));
  await page.click('[data-action="manage-profiles"]');
  await page.click('[data-profile-action="edit"][data-id="camille"]');
  await page.fill('#profile-name', 'Camille B');
  await page.click('#profile-submit');
  assert.ok((await page.locator('#profile-select option').allTextContents()).some((t) => t.includes('Camille B')));
  await page.click('[data-action="manage-profiles"]');
  await page.click('[data-profile-action="delete"][data-id="camille"]');
  assert.equal(await page.locator('#profile-select option').count(), 3);
  await page.click('[data-action="cancel-profile"]');
  console.log('PASS 4 profile CRUD + custom level');

  // Screenshots + responsive
  for (const [name, w, h] of [['desktop', 1280, 900], ['tablet', 768, 1024], ['phone', 390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(120);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (ov > 1) {
      const offenders = await page.evaluate(() => [...document.querySelectorAll('*')]
        .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 2)
        .map((e) => `${e.tagName}#${e.id}.${String(e.className).slice(0, 40)} r=${Math.round(e.getBoundingClientRect().right)}`).slice(0, 8));
      console.log('OVERFLOW', name, ov, offenders);
    }
    assert.ok(ov <= 1, `${name} horizontal overflow ${ov}px`);
    await page.screenshot({ path: path.join(SHOTS, `profile-${name}.png`), fullPage: true });
    console.log(`PASS 5 layout ${name} overflow=${ov}`);
  }
  assert.equal(errors.length, 0, 'page errors: ' + errors.join('; '));
  console.log('ALL PROFILE E2E CHECKS PASSED');
  await browser.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
