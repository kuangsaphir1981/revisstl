// Exporte un paquet de mise à jour hors ligne pour l'application Android : dist/revisstl-bundle.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KB = path.join(ROOT, 'kb');
const read = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(KB, name), 'utf-8')); }
  catch { return fallback; }
};
const bundle = {
  version: 1,
  generatedAt: read('knowledge.json', {}).generatedAt || '',
  knowledge: read('knowledge.json', {}),
  autoQuestions: read('qcm-auto.json', []),
  videos: read('videos.json', { chapters: {} }),
  config: read('qcm-config.json', { perChapter: 3, maxTotal: 1200, includeWeb: true, includePersonal: true }),
};
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist', 'revisstl-bundle.json');
fs.writeFileSync(out, JSON.stringify(bundle), 'utf-8');
console.log(`Paquet prêt : ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} Ko, ${bundle.knowledge.chapters.length} chapitres, ${bundle.autoQuestions.length} QCM auto)`);
