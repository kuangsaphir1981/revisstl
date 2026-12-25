// Lance toute la suite de vérification RévisFamille et imprime un résumé pass/fail.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SCRIPTS = [
  'verify/check.mjs', 'verify/kb-check.mjs', 'verify/chapter-check.mjs',
  'verify/auto-check.mjs', 'verify/qcm-config-check.mjs', 'verify/court-check.mjs',
  'verify/profile-check.mjs', 'verify/p2-check.mjs', 'verify/ai-check.mjs',
  'verify/profile-e2e.cjs', 'verify/e2e-qcm.cjs', 'verify/ai-e2e.cjs',
  'verify/quiz-click-check.cjs', 'verify/atelier-check.cjs',
  'verify/responsive-check.cjs', 'verify/android-bundle-check.cjs',
];

let pass = 0, fail = 0;
for (const script of SCRIPTS) {
  const r = spawnSync(process.execPath, [script], { cwd: ROOT, encoding: 'utf-8', timeout: 180000 });
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${script}`);
  if (!ok) {
    fail += 1;
    console.log((r.stdout || '').split('\n').slice(-8).join('\n'));
    console.log((r.stderr || '').split('\n').slice(-8).join('\n'));
  } else pass += 1;
}
console.log(`\n${pass}/${SCRIPTS.length} verification scripts passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
