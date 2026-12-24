// Serveur local zéro-dépendance pour RévisSTL : fichiers statiques + synchronisation 1-clic du catalogue.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';
const STATUS = path.join(ROOT, 'kb', 'sync-status.json');
const PERSONAL = path.join(ROOT, 'kb', 'personal.json');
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
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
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
    if (pathname === '/api/sync' && req.method === 'POST') {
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
  console.log(`RévisSTL prêt : http://${HOST}:${PORT}`);
  if (!NO_OPEN) {
    const cmd = process.platform === 'win32'
      ? `start "" "http://${HOST}:${PORT}"`
      : process.platform === 'darwin' ? `open "http://${HOST}:${PORT}"` : `xdg-open "http://${HOST}:${PORT}"`;
    spawn(cmd, { shell: true, stdio: 'ignore', detached: true }).unref();
  }
});
