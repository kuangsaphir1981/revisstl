// CLI: génère kb/qcm-auto.js + kb/qcm-auto.json depuis kb/knowledge.json.
// Usage: node kb/qcm-gen-cli.mjs [--per-chapter N] [--max-total N] [--official-only]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateAutoQuestions, normalizeQcmConfig, DEFAULT_QCM_CONFIG } from './qcm-gen.mjs';

const KB = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return /^\d+$/.test(v || '') ? Number(v) : fallback;
};
const flag = (name) => process.argv.includes('--' + name);

const configPath = path.join(KB, 'qcm-config.json');
let saved = {};
try { saved = JSON.parse(fs.readFileSync(configPath, 'utf-8')); } catch {}
const cfg = normalizeQcmConfig({
  ...DEFAULT_QCM_CONFIG,
  ...saved,
  ...(process.argv.includes('--per-chapter') ? { perChapter: arg('per-chapter', saved.perChapter) } : {}),
  ...(process.argv.includes('--max-total') ? { maxTotal: arg('max-total', saved.maxTotal) } : {}),
  ...(flag('include-web') ? { includeWeb: true } : {}),
  ...(flag('no-web') ? { includeWeb: false } : {}),
  ...(flag('official-only') ? { officialOnly: true } : {}),
});

const kb = JSON.parse(fs.readFileSync(path.join(KB, 'knowledge.json'), 'utf-8'));
const questions = generateAutoQuestions(kb, cfg);
fs.writeFileSync(path.join(KB, 'qcm-config.json'), JSON.stringify(cfg, null, 2), 'utf-8');
fs.writeFileSync(path.join(KB, 'qcm-auto.json'), JSON.stringify(questions, null, 1), 'utf-8');
const js = '// Généré par kb/qcm-gen.mjs depuis la base de connaissances. Ne pas éditer à la main.\n'
  + 'export const AUTO_QUESTIONS = ' + JSON.stringify(questions) + ';\n';
fs.writeFileSync(path.join(KB, 'qcm-auto.js'), js, 'utf-8');
console.log(`QCM AUTO: ${questions.length} questions (perChapter=${cfg.perChapter}, maxTotal=${cfg.maxTotal})`);
