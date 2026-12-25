// Construit l'APK Android installable depuis le projet RévisSTL, sans Gradle ni dépendance npm.
// Personnalisation : éditez android/config.json puis lancez `node android/build.mjs`.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID = path.join(ROOT, 'android');
const BUILD = path.join(ANDROID, 'build');
const DIST = path.join(ROOT, 'dist');
const SDK = process.env.ANDROID_HOME || 'C:/Users/kawai/.android-sdk-revisstl';
const JAVA = process.env.JAVA_HOME || 'C:/Program Files/Android/Android Studio/jbr';
const BT = path.join(SDK, 'build-tools', '35.0.0');
const JAR = path.join(SDK, 'platforms', 'android-35', 'android.jar');
const cfg = JSON.parse(fs.readFileSync(path.join(ANDROID, 'config.json'), 'utf-8'));
const KEYSTORE = path.join(ANDROID, 'revisstl.keystore');
const PASS = 'revisstl123';
const ALIAS = 'revisstl';

const env = { ...process.env, JAVA_HOME: JAVA, ANDROID_HOME: SDK };
const run = (cmd, args, opts = {}) => {
  const shell = cmd.toLowerCase().endsWith('.bat');
  const r = spawnSync(cmd, args, { cwd: ROOT, env, encoding: 'utf-8', shell, ...opts });
  if (r.status !== 0) {
    console.error(`FAIL ${path.basename(cmd)} ${args.join(' ')}\n${r.stdout || ''}\n${r.stderr || ''}`);
    process.exit(1);
  }
  return (r.stdout || '').trim();
};
const ensure = (p) => { fs.mkdirSync(p, { recursive: true }); };
const write = (p, s) => { ensure(path.dirname(p)); fs.writeFileSync(p, s, 'utf-8'); };

for (const f of [JAR, path.join(BT, 'aapt2.exe'), path.join(BT, 'd8.bat'), path.join(BT, 'zipalign.exe'), path.join(BT, 'apksigner.bat')]) {
  if (!fs.existsSync(f)) { console.error(`Android SDK manquant : ${f}\nInstallez platforms;android-35 et build-tools;35.0.0.`); process.exit(1); }
}
ensure(BUILD); ensure(DIST);
const PUB = path.join(BUILD, 'assets', 'public');
ensure(PUB);

// 1. Modules ES → script classique unique (compatible file:///android_asset sans CORS).
const MODULES = [
  ['data.js', 'data'],
  ['logic.js', 'logic'],
  ['court.js', 'court'],
  ['kb/stl-questions.js', 'kb/stl-questions'],
  ['kb/kb-data.js', 'kb/kb-data'],
  ['kb/qcm-auto.js', 'kb/qcm-auto'],
  ['kb/videos-data.js', 'kb/videos-data'],
  ['kb/qcm-gen.mjs', 'kb/qcm-gen'],
  ['profiles.js', 'profiles'],
  ['progression.js', 'progression'],
  ['ai.js', 'ai'],
];
const KEY = (p) => p.replace(/^\.\//, '').replace(/\.(m?js)$/, '');
const chunks = ['window.__RMOD__ = window.__RMOD__ || {};'];
for (const [rel, key] of MODULES) {
  let src = fs.readFileSync(path.join(ROOT, rel), 'utf-8');
  const names = [...src.matchAll(/^\s*export\s+(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  src = src.replace(/^import\s+.*?;\s*$/gm, '').replace(/^export\s+/gm, '');
  chunks.push(`(function(){\n${src}\nwindow.__RMOD__['${key}'] = { ${[...new Set(names)].join(', ')} };\n})();`);
}
let app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf-8');
app = app.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm, (_, n, p) => `const ${n} = window.__RMOD__['${KEY(p)}'];`);
app = app.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm, (_, n, p) => `const {${n.replace(/\s+as\s+/g, ': ')}} = window.__RMOD__['${KEY(p)}'];`);
app = app.replace(/await import\('\.\/kb\/kb-data\.js\?t=' \+ stamp\)/g, 'Promise.resolve({ KNOWLEDGE_BASE: KB })');
app = app.replace(/await import\('\.\/kb\/videos-data\.js\?t=' \+ stamp\)/g, 'Promise.resolve({ VIDEO_INDEX })');
app = app.replace(/href="\/\$\{esc\(s\.local\)\}"/g, 'href="${esc(s.url)}"');
chunks.push(app);
write(path.join(PUB, 'app.bundle.js'), chunks.join('\n\n'));

const kb = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'knowledge.json'), 'utf-8'));
const videos = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'videos.json'), 'utf-8'));
const levelsRegistry = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'levels.json'), 'utf-8'));
const achievementsCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'achievements.json'), 'utf-8'));
write(path.join(PUB, 'builtin-data.js'),
  'window.__REVISSTL_BUILTIN_KB__ = ' + JSON.stringify(kb) + ';\n'
  + 'window.__REVISSTL_BUILTIN_VIDEOS__ = ' + JSON.stringify(videos) + ';\n'
  + 'window.__REVISSTL_BUILTIN_LEVELS__ = ' + JSON.stringify(levelsRegistry) + ';\n'
  + 'window.__REVISSTL_BUILTIN_ACHIEVEMENTS__ = ' + JSON.stringify(achievementsCfg) + ';\n');
write(path.join(PUB, 'app-config.json'), JSON.stringify({ ...cfg, builtAt: new Date().toISOString() }, null, 2));

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
html = html.replace('<script type="module" src="app.js"></script>',
  '<script src="bridge.js"></script>\n<script src="builtin-data.js"></script>\n<script src="app.bundle.js"></script>');
write(path.join(PUB, 'index.html'), html);
fs.copyFileSync(path.join(ROOT, 'styles.css'), path.join(PUB, 'styles.css'));
fs.appendFileSync(path.join(PUB, 'styles.css'),
  '\n/* --- Panneau Android --- */\n.android-panel { margin-bottom: 18px; border-top: 5px solid var(--primary); }\n'
  + '.android-panel h3 { margin: 18px 0 10px; font-size: 1rem; }\n'
  + '.android-panel .personal-form { display: grid; gap: 10px; margin: 12px 0; }\n');
fs.copyFileSync(path.join(ANDROID, 'web', 'bridge.js'), path.join(PUB, 'bridge.js'));
// Atelier scientifique (reaction-style) : fichiers classiques, utilisables en file:// sans CORS.
for (const rel of ['atelier.html', 'atelier.css', 'atelier-data.js', 'atelier.js']) {
  fs.copyFileSync(path.join(ROOT, rel), path.join(PUB, rel));
}
ensure(path.join(PUB, 'kb'));
fs.copyFileSync(path.join(ROOT, 'kb', 'videos.json'), path.join(PUB, 'kb', 'videos.json'));

// 2. Ressources Android personnalisées.
const xml = (rel, map) => {
  let s = fs.readFileSync(path.join(ANDROID, rel), 'utf-8');
  for (const [k, v] of Object.entries(map)) s = s.split(k).join(v);
  const dest = path.join(BUILD, rel.replace(/^src\//, '').replace(/^res\//, 'res/'));
  write(dest, s);
};
const appName = cfg.appName.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const safeId = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.applicationId)
  ? cfg.applicationId : 'com.revisstl.biochimie';
xml('src/AndroidManifest.xml', { __APPLICATION_ID__: safeId });
xml('res/values/strings.xml', { __APP_NAME__: appName });
xml('res/values/styles.xml', { __THEME_COLOR__: cfg.themeColor || '#1f4d3f' });
xml('res/drawable/ic_launcher.xml', { __THEME_COLOR__: cfg.themeColor || '#1f4d3f' });
const pkgDir = path.join(BUILD, 'gen', ...safeId.split('.'));
ensure(pkgDir);

// 3. aapt2 compile / link.
run(path.join(BT, 'aapt2.exe'), ['compile', '--dir', path.join(BUILD, 'res'), '-o', path.join(BUILD, 'res.flata')]);
run(path.join(BT, 'aapt2.exe'), ['link', '-o', path.join(BUILD, 'base.apk'),
  '-I', JAR, '--manifest', path.join(BUILD, 'AndroidManifest.xml'),
  '--java', path.join(BUILD, 'gen'), '-R', path.join(BUILD, 'res.flata'),
  '--auto-add-overlay', '--min-sdk-version', String(cfg.minSdk || 26),
  '--target-sdk-version', String(cfg.targetSdk || 35),
  '--version-code', String(cfg.versionCode || 1), '--version-name', String(cfg.versionName || '1.0.0')]);

// 4. javac + d8 (dex).
const javaBin = path.join(JAVA, 'bin', 'javac.exe');
const classes = path.join(BUILD, 'classes');
ensure(classes);
const javaFiles = [path.join(pkgDir, 'R.java'), path.join(ANDROID, 'src', 'MainActivity.java')];
run(javaBin, ['--release', '17', '-encoding', 'UTF-8', '-cp', JAR, '-d', classes, ...javaFiles]);
const classFiles = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.class')) classFiles.push(p);
  }
};
walk(classes);
const dexDir = path.join(BUILD, 'dex');
ensure(dexDir);
run(path.join(BT, 'd8.bat'), ['--lib', JAR, '--min-api', String(cfg.minSdk || 26),
  '--output', dexDir, ...classFiles]);

// 5. Assemblage, alignement, signature.
run('python', [path.join(ANDROID, 'pack.py'), path.join(BUILD, 'base.apk'),
  path.join(BUILD, 'unsigned.apk'), path.join(BUILD, 'dex', 'classes.dex'), PUB]);
run(path.join(BT, 'zipalign.exe'), ['-p', '-f', '4', path.join(BUILD, 'unsigned.apk'), path.join(BUILD, 'aligned.apk')]);
if (!fs.existsSync(KEYSTORE)) {
  console.log('Création du keystore de signature (à conserver pour les mises à jour)…');
  run(path.join(JAVA, 'bin', 'keytool.exe'), ['-genkeypair', '-keystore', KEYSTORE,
    '-alias', ALIAS, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
    '-storepass', PASS, '-keypass', PASS, '-dname', 'CN=RevisSTL, OU=Education, O=RevisSTL, L=Paris, C=FR']);
}
const outApk = path.join(DIST, `${cfg.apkName || 'RevisSTL'}_v${cfg.versionName}.apk`);
run(path.join(BT, 'apksigner.bat'), ['sign', '--ks', KEYSTORE, '--ks-key-alias', ALIAS,
  '--ks-pass', 'pass:' + PASS, '--key-pass', 'pass:' + PASS, '--out', outApk, path.join(BUILD, 'aligned.apk')]);
try { fs.unlinkSync(outApk + '.idsig'); } catch {}
const verify = run(path.join(BT, 'apksigner.bat'), ['verify', '--verbose', outApk]);
const mb = (fs.statSync(outApk).size / 1024 / 1024).toFixed(2);
console.log(`\nAPK PRÊT : ${outApk} (${mb} Mo)`);
console.log(`  Application : ${appName} (${safeId}) v${cfg.versionName}`);
console.log(`  Vérification : ${verify.split('\n').filter((l) => /Verified using|Number of signers/i.test(l)).join(' | ')}`);
console.log(`  Keystore : ${KEYSTORE} (ne pas supprimer : requis pour les futures mises à jour)`);
