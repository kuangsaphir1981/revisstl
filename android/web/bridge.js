/* RévisSTL Android — pont natif, mises à jour personnalisées et notes locales.
 * Chargé en deux temps : bootstrap() avant app.js, mount() après app.js.
 */
(function () {
  const NOTES_KEY = 'revisstl.android.notes.v1';
  const BUNDLE_KEY = 'revisstl.bundle.v1';
  const URL_KEY = 'revisstl.sync-url.v1';
  const bridge = window.RevisBridge || null;
  let cfg = {};
  try { cfg = JSON.parse(bridge.getConfig() || '{}'); } catch {}
  window.__REVISSTL_APP_CONFIG__ = cfg;

  function bootstrap() {
    if (!bridge) return;
    try {
      const raw = bridge.getBundle();
      if (raw) localStorage.setItem(BUNDLE_KEY, raw);
    } catch {}
    try {
      if (!localStorage.getItem(URL_KEY) && cfg.defaultSyncUrl) {
        localStorage.setItem(URL_KEY, cfg.defaultSyncUrl);
      }
    } catch {}
  }

  function readNotes() {
    try { const v = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  }
  function saveNotes(notes) {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  }
  function slug(s) {
    return String(s || 'note').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'note';
  }
  function baseKnowledge() {
    try { return JSON.parse(localStorage.getItem(BUNDLE_KEY) || '{}').knowledge || window.__REVISSTL_BUILTIN_KB__; }
    catch { return window.__REVISSTL_BUILTIN_KB__; }
  }
  function mergeNotes(knowledge, notes) {
    const kb = JSON.parse(JSON.stringify(knowledge || window.__REVISSTL_BUILTIN_KB__ || {}));
    kb.chapters = (kb.chapters || []).filter((c) => c.track !== 'personnel');
    kb.fiches = (kb.fiches || []).filter((f) => f.origin !== 'personnel');
    for (const n of notes) {
      const id = 'perso-' + slug(n.title) + '-' + String(n.id || '');
      const pts = String(n.content || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      kb.chapters.push({ id, subject: n.subject === 'chimie' ? 'chimie' : 'svt',
        track: 'personnel', title: n.title, subtitle: 'Ma note personnelle', source: n.source || '' });
      kb.fiches.push({ id: 'k-' + id, chapterId: id, title: n.title,
        summary: pts[0]?.slice(0, 190) || '', points: pts.slice(0, 16),
        source: n.source || '', sourceTitle: n.title, origin: 'personnel' });
    }
    kb.stats = { ...(kb.stats || {}), chapters: kb.chapters.length, fiches: kb.fiches.length };
    return kb;
  }
  function persistBundle(knowledge, videos, qcmConfig, msg) {
    const current = (() => { try { return JSON.parse(localStorage.getItem(BUNDLE_KEY) || '{}'); } catch { return {}; } })();
    const b = {
      version: 1,
      generatedAt: knowledge.generatedAt || new Date().toISOString(),
      knowledge: mergeNotes(knowledge, readNotes()),
      videos: videos || current.videos || window.__REVISSTL_BUILTIN_VIDEOS__ || { chapters: {} },
      qcmConfig: qcmConfig || current.qcmConfig || { perChapter: 3, maxTotal: 1200, includeWeb: true, includePersonal: true },
    };
    const text = JSON.stringify(b);
    localStorage.setItem(BUNDLE_KEY, text);
    if (bridge) bridge.saveBundle(text);
    if (msg) toast(msg);
    setTimeout(() => location.reload(), 350);
  }
  function toast(msg) {
    if (bridge) bridge.toast(msg);
    else window.alert(msg);
  }

  // Appelé par MainActivity après sélection d'un fichier .json.
  window.onRevisBundleImportedBase64 = function (b64) {
    try {
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      const knowledge = data.knowledge || (data.knowledge?.chapters ? data.knowledge : null);
      if (!knowledge || !Array.isArray(knowledge.chapters) || !knowledge.chapters.length) {
        toast('Ce fichier n’est pas un paquet RévisSTL valide.');
        return;
      }
      persistBundle(knowledge, data.videos, data.qcmConfig, 'Paquet importé : base mise à jour.');
    } catch (e) {
      toast('Import impossible : ' + e.message);
    }
  };

  function escape(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function renderNotes() {
    const box = document.getElementById('android-notes-list');
    if (!box) return;
    const notes = readNotes();
    box.innerHTML = notes.length
      ? notes.map((n) => `<div class="source-row"><div><strong>${escape(n.title)}</strong><div class="muted">${escape(n.subject)} · ${escape(String(n.content).slice(0, 80))}…</div></div><button type="button" class="btn btn-ghost btn-sm danger" data-android-action="del-note" data-id="${escape(n.id)}">Supprimer</button></div>`).join('')
      : '<p class="muted">Aucune note locale. Ajoutez un cours de votre professeur : il générera ses propres QCM.</p>';
  }
  function panelHtml() {
    const url = (() => { try { return localStorage.getItem(URL_KEY) || cfg.defaultSyncUrl || ''; } catch { return ''; } })();
    const kb = window.__REVISSTL_BUILTIN_KB__ || {};
    return `<section id="android-panel" class="panel android-panel">
      <div class="section-head">
        <div><h2>📱 RévisSTL Android · version personnalisée</h2>
        <p class="muted">Mises à jour autonomes : serveur local, fichier .json ou notes personnelles. Tout fonctionne hors ligne.</p></div>
        <span class="badge badge-track">v${escape(cfg.versionName || '1.0.0')} · base du ${escape(String(kb.generatedAt || '').slice(0, 10) || '—')}</span>
      </div>
      <label class="field">Adresse du serveur de mise à jour (ordinateur / réseau local)
        <input id="android-sync-url" type="url" placeholder="http://192.168.1.10:4173" value="${escape(url)}">
      </label>
      <div class="setup-actions">
        <button type="button" class="btn btn-primary" data-android-action="server-sync">⬇ Actualiser depuis le serveur</button>
        <button type="button" class="btn btn-secondary" data-android-action="pick-file">📂 Importer un paquet .json</button>
        <button type="button" class="btn btn-ghost" data-android-action="reset-builtin">↩ Revenir à la base intégrée</button>
      </div>
      <h3>Mes notes personnelles (génèrent des QCM)</h3>
      <form id="android-note-form" class="personal-form">
        <label class="field">Titre <input id="android-note-title" type="text" required maxlength="120" placeholder="Ex. : Dosage enzymatique"></label>
        <label class="field">Matière <select id="android-note-subject"><option value="svt">SVT / Biochimie</option><option value="chimie">Chimie / Physique</option></select></label>
        <label class="field">Contenu (une notion par ligne) <textarea id="android-note-content" rows="4" required placeholder="Définition : …&#10;Point clé : …"></textarea></label>
        <button type="submit" class="btn btn-primary">Ajouter et régénérer les QCM</button>
      </form>
      <div id="android-notes-list" class="personal-list"></div>
    </section>`;
  }

  function mount() {
    if (!bridge) return;
    const host = document.getElementById('qcm-config-panel');
    if (!host || document.getElementById('android-panel')) return;
    host.insertAdjacentHTML('afterend', panelHtml());
    renderNotes();
    document.getElementById('android-sync-url').addEventListener('change', (e) => {
      localStorage.setItem(URL_KEY, e.target.value.trim());
    });
    document.getElementById('android-note-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('android-note-title').value.trim();
      const content = document.getElementById('android-note-content').value.trim();
      const subject = document.getElementById('android-note-subject').value;
      if (!title || !content) return;
      const notes = readNotes();
      notes.unshift({ id: Date.now().toString(36), title, content, subject });
      saveNotes(notes.slice(0, 100));
      persistBundle(baseKnowledge(), null, null, 'Note ajoutée : QCM régénérés.');
    });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-android-action]');
    if (!btn) return;
    const act = btn.dataset.androidAction;
    if (act === 'del-note') {
      saveNotes(readNotes().filter((n) => String(n.id) !== String(btn.dataset.id)));
      persistBundle(baseKnowledge(), null, null, 'Note supprimée.');
    } else if (act === 'pick-file') {
      bridge.pickBundleFile();
    } else if (act === 'reset-builtin') {
      if (bridge) bridge.clearBundle();
      localStorage.removeItem(BUNDLE_KEY);
      toast('Base intégrée restaurée.');
      setTimeout(() => location.reload(), 300);
    } else if (act === 'server-sync') {
      const base = (document.getElementById('android-sync-url')?.value || '').trim().replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(base)) { toast('Adresse du serveur invalide.'); return; }
      toast('Téléchargement de la base…');
      fetch(base + '/api/bundle', { cache: 'no-store' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((b) => {
          if (!b?.knowledge?.chapters?.length) throw new Error('Paquet vide');
          persistBundle(b.knowledge, b.videos, b.qcmConfig, 'Base mise à jour depuis le serveur.');
        })
        .catch((err) => toast('Connexion impossible : ' + err.message));
    }
  });

  bootstrap();
  window.__REVISSTL_MOUNT_ANDROID__ = mount;
  window.addEventListener('DOMContentLoaded', () => setTimeout(mount, 60));
})();
