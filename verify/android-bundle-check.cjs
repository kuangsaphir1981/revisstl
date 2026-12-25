// Vérifie le bundle WebView Android (file:///android_asset équivalent) avec et sans pont natif.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PAGE = 'file:///' + path.resolve(__dirname, '..', 'android', 'build', 'assets', 'public', 'index.html').replace(/\\/g, '/');

(async () => {
  const exe = process.env.PLAYWRIGHT_CHROME || 'C:/Users/kawai/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
  const browser = await chromium.launch({ headless: true, executablePath: fs.existsSync(exe) ? exe : undefined });

  // 1. Sans pont natif : le bundle classique fonctionne hors ligne.
  const p1 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const e1 = [];
  p1.on('pageerror', (e) => e1.push(e.message));
  await p1.goto(PAGE, { waitUntil: 'load' });
  await p1.click('[data-view="kb"]');
  await p1.waitForSelector('#qcm-config-panel');
  const count = await p1.textContent('#qcm-config-count');
  const autoCount = Number(count.match(/(\d+) QCM auto/)?.[1]);
  assert.ok(autoCount > 0, `unexpected offline bundle count: ${count}`);
  assert.ok(await p1.locator('#profile-select option').count() >= 3, 'multi-profile switcher missing from offline bundle');
  assert.equal(e1.length, 0, `page errors (plain): ${e1.join('; ')}`);
  console.log('PASS offline bundle loads without errors:', count.trim());
  await p1.close();

  // 2. Avec pont natif simulé : panneau Android, notes locales et régénération des QCM.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    const store = {};
    window.RevisBridge = {
      getConfig: () => JSON.stringify({ appName: 'RévisSTL', versionName: '1.0.0', defaultSyncUrl: 'http://192.168.1.10:4173' }),
      getBundle: () => store.bundle || '',
      saveBundle: (s) => { store.bundle = s; return true; },
      clearBundle: () => { delete store.bundle; },
      pickBundleFile: () => {},
      toast: (m) => { window.__LAST_TOAST__ = m; },
    };
  });
  const p2 = await ctx.newPage();
  const e2 = [];
  p2.on('pageerror', (e) => e2.push(e.message));
  await p2.goto(PAGE, { waitUntil: 'load' });
  await p2.click('[data-view="kb"]');
  await p2.waitForSelector('#android-panel');
  const before = await p2.textContent('#qcm-config-count');
  await p2.fill('#android-note-title', 'Dosage enzymatique — méthode');
  await p2.fill('#android-note-content', 'Définition : Le dosage enzymatique mesure la vitesse de transformation du substrat en produit.\nPoint clé : La vitesse initiale est proportionnelle à la concentration en enzyme.');
  await p2.click('#android-note-form button[type="submit"]');
  await p2.waitForFunction(() => document.querySelector('#android-panel') && document.querySelector('#android-notes-list strong'), null, { timeout: 8000 });
  await p2.click('[data-view="kb"]');
  const after = await p2.textContent('#qcm-config-count');
  const nBefore = Number(before.match(/(\d+) QCM auto/)?.[1]);
  const nAfter = Number(after.match(/(\d+) QCM auto/)?.[1]);
  assert.ok(nAfter > nBefore, `personal notes did not create QCM: ${nBefore} -> ${nAfter}`);
  assert.equal(e2.length, 0, `page errors (bridge): ${e2.join('; ')}`);
  console.log('PASS Android bridge notes -> QCM:', before.trim(), '->', after.trim());
  await ctx.close();
  await browser.close();
  console.log('OK 2 Android bundle checks');
})().catch((e) => { console.error(e); process.exit(1); });
