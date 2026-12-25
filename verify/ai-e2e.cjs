// End-to-end check for P3 AI assistant (local fallback + configured model + privacy).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const AI_CONFIG_FILE = path.join(os.homedir(), '.revisfamille', 'config.json');
const hadFile = fs.existsSync(AI_CONFIG_FILE);
const original = hadFile ? fs.readFileSync(AI_CONFIG_FILE, 'utf-8') : null;
const SECRET = 'sk-E2E-SECRET-9999';
let mock = null;
let lastBody = null;
let lastAuth = '';

let failed = false;
(async () => {
  mock = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      lastAuth = String(req.headers.authorization || '');
      lastBody = JSON.parse(data || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        model: lastBody.model,
        choices: [{ message: { role: 'assistant', content: '**Explication IA** : une fraction représente une part d’un tout.' } }],
      }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const mockURL = `http://127.0.0.1:${mock.address().port}/v1`;

  const exe = process.env.PLAYWRIGHT_CHROME || 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });

  // 1. Sans configuration : dégradation locale, aucune erreur
  await page.click('[data-view="ai"]');
  assert.ok((await page.textContent('.ai-banner')).includes('Aucun modèle'));
  await page.click('[data-action="ai-task"][data-task="plan"]');
  await page.click('[data-action="ai-ask"]');
  assert.ok((await page.textContent('.ai-badge')).includes('Réponse depuis la base'));
  assert.ok((await page.textContent('.ai-answer-body')).includes('Plan de révision') && (await page.textContent('.ai-answer-body')).includes('min'));
  console.log('PASS local fallback without API key');

  // 2. Configuration : préréglages, test, enregistrement
  await page.click('[data-action="ai-config"]');
  await page.selectOption('#ai-provider', 'custom');
  await page.fill('#ai-baseurl', mockURL);
  await page.fill('#ai-model', 'mock-tuteur');
  await page.fill('#ai-key', SECRET);
  await page.click('[data-action="ai-test"]');
  await page.waitForFunction(() => document.querySelector('#ai-test-result')?.textContent.includes('Connexion réussie'));
  assert.equal(lastAuth, `Bearer ${SECRET}`);
  await page.click('[data-action="ai-save-config"]');
  await page.waitForFunction(() => document.querySelector('.ai-banner')?.textContent.includes('mock-tuteur'));
  console.log('PASS config dialog, presets and connection test');

  // 3. Réponse IA complète, Contextualisée au niveau 6e
  await page.selectOption('#profile-select', '6e');
  await page.click('[data-action="ai-task"][data-task="chapter"]');
  await page.selectOption('#ai-chapter', { index: 1 });
  await page.click('[data-action="ai-ask"]');
  await page.waitForFunction(() => document.querySelector('.ai-answer-body')?.textContent.includes('Explication IA'));
  assert.ok((await page.textContent('.ai-badge')).includes('mock-tuteur'));
  assert.ok(lastBody.messages[0].content.includes('6e · Collège'), 'level context missing');
  console.log('PASS configured model answer is level-scoped');

  // 4. Confidentialité : la clé n'apparaît ni dans la page ni dans le bundle
  const html = await page.content();
  assert.ok(!html.includes(SECRET), 'secret leaked into DOM');
  const bundle = await page.evaluate(() => fetch('/api/bundle').then((r) => r.json()));
  assert.ok(!JSON.stringify(bundle).includes(SECRET), 'secret leaked into bundle');
  const pub = await page.evaluate(() => fetch('/api/ai/config').then((r) => r.json()));
  assert.ok(!JSON.stringify(pub).includes(SECRET), 'secret leaked into /api/ai/config');
  console.log('PASS API key never reaches DOM, bundle or public config');

  // 5. Raccourci « Expliquer avec l'IA » depuis une erreur réelle
  await page.click('[data-view="quiz"]');
  await page.click('[data-action="start-filtered"]');
  for (let i = 0; i < 6; i++) {
    await page.locator('.options .option').first().click();
    if (await page.locator('[data-action="ai-explain-mistake"]').count()) break;
    await page.click('[data-action="next-question"]');
  }
  await page.click('[data-action="ai-explain-mistake"]');
  assert.equal(await page.evaluate(() => document.querySelector('.tab[aria-current="page"]')?.dataset.view), 'ai');
  assert.ok((await page.textContent('#ai-question')).includes('Pourquoi ai-je me trompé'));
  console.log('PASS mistake shortcut opens AI view with prefilled context');
  assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
  await browser.close();
  console.log('OK AI E2E checks');
})().catch((e) => { console.error(e); failed = true; }).finally(async () => {
  if (mock) await new Promise((r) => mock.close(r));
  if (hadFile) fs.writeFileSync(AI_CONFIG_FILE, original, 'utf-8');
  else { try { fs.unlinkSync(AI_CONFIG_FILE); } catch {} }
  if (failed) process.exit(1);
});
