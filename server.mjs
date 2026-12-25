// Serveur local zéro-dépendance pour RévisFamille : fichiers statiques + synchronisation 1-clic du catalogue.
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleAIRequest } from './ai-server.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const STATUS = path.join(ROOT, 'kb', 'sync-status.json');
const PERSONAL = path.join(ROOT, 'kb', 'personal.json');
const QCM_CONFIG = path.join(ROOT, 'kb', 'qcm-config.json');
const NO_OPEN = process.argv.includes('--no-open');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

let syncChild = null;

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readJSON(body) {
  return new Promise((resolve, reject) => {
    let data = '';
    body.on('data', (c) => { data += c; if (data.length > 2_000_000) reject(new Error('Trop volumineux')); });
    body.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { reject(new Error('JSON invalide')); } });
    body.on('error', reject);
  });
}

function startSync() {
  if (syncChild && syncChild.exitCode === null) return { started: false, reason: 'already-running' };
  syncChild = spawn('python', [path.join(ROOT, 'kb', 'sync.py')], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  syncChild.on('exit', () => { syncChild = null; });
  return { started: true };
}

function readStatus() {
  try { return JSON.parse(fs.readFileSync(STATUS, 'utf-8')); }
  catch { return { state: 'idle', step: 'Catalogue prêt', progress: 100, stats: {} }; }
}

function readPersonal() {
  try { return JSON.parse(fs.readFileSync(PERSONAL, 'utf-8')); }
  catch { return { notes: [] }; }
}

function readQcmConfig() {
  try { return JSON.parse(fs.readFileSync(QCM_CONFIG, 'utf-8')); }
  catch { return { perChapter: 3, maxTotal: 1200, includeWeb: true, includePersonal: true, officialOnly: false }; }
}

function saveQcmConfig(raw) {
  const clamp = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
  };
  const prev = readQcmConfig();
  const cfg = {
    perChapter: clamp(raw.perChapter, 1, 12, prev.perChapter),
    maxTotal: clamp(raw.maxTotal, 20, 2000, prev.maxTotal),
    includeWeb: raw.includeWeb !== undefined ? !!raw.includeWeb : prev.includeWeb !== false,
    includePersonal: raw.includePersonal !== undefined ? !!raw.includePersonal : prev.includePersonal !== false,
    officialOnly: raw.officialOnly !== undefined ? !!raw.officialOnly : !!prev.officialOnly,
  };
  fs.writeFileSync(QCM_CONFIG, JSON.stringify(cfg, null, 2), 'utf-8');
  return cfg;
}

function regenerateQcm() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'kb', 'qcm-gen-cli.mjs')], {
    cwd: ROOT, encoding: 'utf-8', timeout: 120000,
  });
  if (r.status !== 0) throw new Error(r.stderr || 'Échec de génération des QCM');
  return r.stdout.trim();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (pathname === '/api/status' && req.method === 'GET') {
      let kb = {};
      try { kb = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'knowledge.json'), 'utf-8')); } catch {}
      return send(res, 200, {
        offline: false,
        sync: readStatus(),
        stats: kb.stats || {},
        generatedAt: kb.generatedAt || '',
        sources: (kb.sources || []).length,
        personalNotes: readPersonal().notes.length,
      });
    }
    if (pathname === '/api/qcm-config' && req.method === 'GET') {
      let count = 0;
      try { count = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'qcm-auto.json'), 'utf-8')).length; } catch {}
      return send(res, 200, { config: readQcmConfig(), autoQuestions: count });
    }
    if (pathname === '/api/qcm-config' && req.method === 'POST') {
      const cfg = saveQcmConfig(await readJSON(req));
      const log = regenerateQcm();
      return send(res, 200, { ok: true, config: cfg, autoQuestions: JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', 'qcm-auto.json'), 'utf-8')).length, log });
    }
    if (pathname === '/api/bundle' && req.method === 'GET') {
      const read = (name, fallback) => {
        try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'kb', name), 'utf-8')); }
        catch { return fallback; }
      };
      return send(res, 200, {
        version: 1,
        generatedAt: read('knowledge.json', {}).generatedAt || '',
        knowledge: read('knowledge.json', {}),
        autoQuestions: read('qcm-auto.json', []),
        videos: read('videos.json', { chapters: {} }),
        config: readQcmConfig(),
      });
    }
    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readJSON(req);
      if (body && (body.perChapter !== undefined || body.maxTotal !== undefined || body.includeWeb !== undefined || body.includePersonal !== undefined || body.officialOnly !== undefined)) {
        saveQcmConfig(body);
      }
      return send(res, 200, startSync());
    }
    if (pathname === '/api/sync/status' && req.method === 'GET') {
      return send(res, 200, readStatus());
    }
    if (pathname === '/api/personal' && req.method === 'GET') {
      return send(res, 200, readPersonal());
    }
    if (pathname === '/api/personal' && req.method === 'POST') {
      const item = await readJSON(req);
      const title = String(item.title || '').trim().slice(0, 120);
      const content = String(item.content || '').trim().slice(0, 12000);
      const source = String(item.source || '').trim().slice(0, 500);
      if (!title || !content) return send(res, 400, { error: 'Titre et contenu requis.' });
      if (source && !/^https?:\/\//i.test(source)) return send(res, 400, { error: 'Lien invalide.' });
      const db = readPersonal();
      db.notes = db.notes.filter((n) => n.title !== title);
      db.notes.unshift({ id: Date.now().toString(36), title, content, subject: item.subject === 'chimie' ? 'chimie' : 'svt', source, addedAt: new Date().toISOString() });
      db.notes = db.notes.slice(0, 200);
      fs.writeFileSync(PERSONAL, JSON.stringify(db, null, 2), 'utf-8');
      const s = startSync();
      return send(res, 200, { ok: true, notes: db.notes.length, sync: s });
    }
    if (pathname.startsWith('/api/personal/') && req.method === 'DELETE') {
      const id = pathname.slice('/api/personal/'.length);
      const db = readPersonal();
      db.notes = db.notes.filter((n) => n.id !== id);
      fs.writeFileSync(PERSONAL, JSON.stringify(db, null, 2), 'utf-8');
      startSync();
      return send(res, 200, { ok: true, notes: db.notes.length });
    }

    if (pathname.startsWith('/api/ai/')) {
      const handled = await handleAIRequest(pathname, req.method, await readJSON(req), res, send);
      if (handled !== false) return handled;
    }

    // Fichiers statiques (safe path)
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT + path.sep) && full !== path.join(ROOT, 'index.html')) {
      return send(res, 403, { error: 'Accès refusé' });
    }
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return send(res, 404, { error: 'Introuvable' });
    }
    const ext = path.extname(full).toLowerCase();
    send(res, 200, fs.readFileSync(full), MIME[ext] || 'application/octet-stream');
  } catch (err) {
    send(res, 500, { error: String(err.message || err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`RévisFamille prêt : http://${HOST}:${PORT}`);
  if (HOST === '0.0.0.0') {
    const ips = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
    for (const ip of ips) console.log(`  Adresse tablette : http://${ip}:${PORT}`);
  }
  if (!NO_OPEN) {
    const cmd = process.platform === 'win32'
      ? `start "" "http://${HOST}:${PORT}"`
      : process.platform === 'darwin' ? `open "http://${HOST}:${PORT}"` : `xdg-open "http://${HOST}:${PORT}"`;
    spawn(cmd, { shell: true, stdio: 'ignore', detached: true }).unref();
  }
});
