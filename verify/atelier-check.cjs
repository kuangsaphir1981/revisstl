/* Atelier scientifique : 属性 + 端到端交互 + 多分辨率截图验证 */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
try { module.paths.push('C:/Users/kawai/AppData/Local/npm-cache/_npx/0b9ff77863cb6e9f/node_modules'); } catch {}
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'atelier.html';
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
  const BASE = process.env.ATELIER_URL || base;
  const exe = process.env.PLAYWRIGHT_CHROME || 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + '/atelier.html', { waitUntil: 'load' });
  await page.waitForSelector('#equation-bar .coeff-btn');

  // 1. 初始化：默认法语，方程系数已初始化，无 undefined
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  const eqText = await page.textContent('#equation-bar');
  assert.ok(!/undefined/.test(eqText), `equation has undefined: ${eqText}`);
  assert.ok(eqText.includes('Équation non équilibrée'), 'initial equation should be unbalanced');
  assert.equal(await page.locator('#equation-bar .coeff-btn').count(), 3);
  assert.ok((await page.textContent('#hud-order')).includes('Commande 1/6'));
  assert.ok((await page.textContent('#btn-ignite')).includes('Allumer'));
  console.log('PASS 1 init (fr default):', eqText.replace(/\s+/g, ' ').trim());

  // 2. 两大学科与关卡（法语）
  assert.equal(await page.locator('.disc-tab').count(), 2);
  assert.ok((await page.textContent('#disc-tabs')).includes('Sciences du vivant & médecine'));
  assert.ok((await page.textContent('#disc-tabs')).includes('Chimie & science des matériaux'));
  await page.click('[data-disc="bio"]');
  assert.equal(await page.locator('#level-strip .level-chip').count(), 6);
  assert.ok((await page.textContent('#hud-order')).includes('ATP'));
  await page.click('[data-order="photo"]');
  assert.equal(await page.locator('#equation-bar .coeff-btn').count(), 4);
  console.log('PASS 2 disciplines & levels');

  // 3. 错误点火 → 扣红点 + 教学卡 + YouTube 链接
  await page.click('#btn-ignite');
  await page.waitForSelector('#feedback-panel:not([hidden])');
  const bad = await page.textContent('#feedback-panel');
  assert.ok(bad.includes('équilibrée'), `missing balance message: ${bad}`);
  const vidLinks = await page.locator('#feedback-panel a[href*="youtube.com"]').count();
  assert.ok(vidLinks >= 1, 'missing remediation video link');
  assert.equal(await page.locator('.rent-dot.lost').count(), 1);
  console.log('PASS 3 mistake feedback + YouTube remediation');

  // 4. 产物瓶引导 + 正确配平 + 精准投料 + 点火 → 过关前进
  await page.click('[data-disc="chimie"]');
  await page.click('[data-order="mgo"]');
  assert.ok((await page.textContent('#products')).includes('1 MgO'), 'product should start at coefficient 1');
  await page.click('[data-product]');
  assert.ok((await page.textContent('#scene-toast')).includes('nombres ronds'), 'product click should explain balancing');
  assert.ok(await page.locator('#equation-bar .coeff-btn.nudge').count() >= 3, 'coefficients should pulse as hint');
  // 系数 2,1,2
  await page.click('[data-coeff="0"]'); // 1 -> 2
  await page.click('[data-coeff="2"]'); // 1 -> 2
  assert.ok((await page.textContent('#equation-bar')).includes('Équation équilibrée'));
  assert.ok((await page.textContent('#products')).includes('2 MgO'), 'balanced product coefficient should become 2');
  const target = Number((await page.textContent('#hud-order')).match(/(\d+)\s+mol/)[1]);
  // 2 Mg + 1 O₂ → 2 MgO：产出 target mol 需 target mol Mg 与 target/2 mol O₂
  for (let i = 0; i < target; i++) await page.click('[data-pour="0"]');
  for (let i = 0; i < target / 2; i++) await page.click('[data-pour="1"]');
  assert.ok((await page.textContent('#scale-left')).includes(`${target} Mg`));
  await page.click('#btn-ignite');
  await page.waitForFunction(() => document.querySelector('#hud-order')?.textContent.includes('Commande 2/6'));
  await page.waitForTimeout(600);
  assert.ok((await page.textContent('#hud-meta')).includes('🪙 14') || (await page.textContent('#hud-meta')).includes('🪙 12'));
  console.log('PASS 4 balanced + exact pour + ignite → order 2/6');

  // 4b. 化学订单的错题视频必须是化学主题，不能串到 ATP 生物视频
  await page.click('#btn-ignite');
  await page.waitForSelector('#feedback-panel:not([hidden])');
  const chemFb = await page.textContent('#feedback-panel');
  assert.ok(!/ATP/i.test(chemFb), 'chemistry order must not recommend ATP video');
  assert.ok((await page.locator('#feedback-panel a[href*="youtube.com"]').count()) >= 1, 'chemistry remediation video missing');
  await page.click('[data-fb="next"]');
  console.log('PASS 4b chemistry video remediation (no ATP cross-topic)');

  // 5. 中文可选切换并恢复法语
  await page.click('#btn-lang');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
  assert.ok((await page.textContent('#hud-order')).includes('订单'));
  assert.ok((await page.textContent('#btn-ignite')).includes('点火'));
  await page.click('#btn-lang');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  assert.ok((await page.textContent('#hud-order')).includes('Commande'));
  console.log('PASS 5 fr/zh optional toggle');

  // 5b. 回归：错误后点「Recommencer」必须清空旧报错与系数，Allumer 立即可用
  await page.click('[data-order="mgo"]');
  await page.click('[data-coeff="0"]'); // 2 Mg + 1 O2 → 1 MgO，故意不配平
  await page.click('#btn-ignite');
  await page.waitForSelector('#feedback-panel:not([hidden])');
  assert.ok((await page.textContent('#feedback-panel')).includes('2 Mg'), 'feedback should show attempted coefficients');
  await page.click('#btn-reset');
  assert.equal(await page.locator('#feedback-panel').isHidden(), true, 'reset must clear stale error panel');
  assert.equal(await page.locator('#equation-bar .coeff-btn[data-coeff="0"]').textContent(), '1', 'reset must clear coefficients');
  assert.equal(await page.locator('#equation-bar .coeff-btn.nudge').count(), 0, 'reset must clear nudge animation');
  await page.click('[data-coeff="0"]');
  await page.click('[data-coeff="2"]');
  const target2 = Number((await page.textContent('#hud-order')).match(/(\d+)\s+mol/)[1]);
  for (let i = 0; i < target2; i++) await page.click('[data-pour="0"]');
  for (let i = 0; i < target2 / 2; i++) await page.click('[data-pour="1"]');
  await page.click('#btn-ignite');
  await page.waitForFunction(() => document.querySelector('#hud-order')?.textContent.includes('Commande 2/6'));
  await page.waitForTimeout(600);
  console.log('PASS 5b reset clears stale error + Allumer responsive');

  // 5c. 三次失误卡死态 → 重置可恢复完整生命与可点火状态
  const livesLeft = 3 - await page.locator('.rent-dot.lost').count();
  for (let i = 0; i < livesLeft; i++) await page.click('#btn-ignite');
  assert.equal(await page.locator('.rent-dot.lost').count(), 3, 'mistakes should exhaust lives');
  assert.equal(await page.locator('#feedback-panel').isVisible(), true, 'bankrupt feedback visible');
  await page.click('#btn-reset');
  assert.equal(await page.locator('.rent-dot.lost').count(), 0, 'reset should restore lives');
  assert.equal(await page.locator('#feedback-panel').isHidden(), true, 'reset should clear bankrupt feedback');
  assert.ok((await page.textContent('#btn-ignite')).includes('Allumer'), 'ignite button should be active again');
  console.log('PASS 5c bankrupt state recovery');

  // 6. 多分辨率无横向溢出 + 截图
  for (const [name, w, h] of [
    ['desktop', 1280, 900], ['tablet-landscape', 1024, 768],
    ['tablet-portrait', 768, 1024], ['phone', 390, 844],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(120);
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(ov <= 1, `${name} horizontal overflow ${ov}px`);
    await page.screenshot({ path: path.join(SHOTS, `atelier-${name}.png`), fullPage: true });
    console.log(`PASS 6 layout ${name} (${w}x${h}) overflow=${ov}`);
  }
  assert.equal(errors.length, 0, `pageerror: ${errors.join('; ')}`);
  console.log('ALL ATELIER CHECKS PASSED');
  await browser.close();
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
