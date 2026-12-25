// Assistant IA RévisFamille (P3) : configuration locale/API, tâches pédagogiques et dégradation hors-ligne.
// La clé API saisie dans le navigateur (mode Android hors serveur) reste dans localStorage de l'appareil
// et n'est jamais incluse dans l'export JSON ni dans le bundle de mise à jour.

export const AI_TASKS = [
  { id: 'mistake', icon: '✍️', label: 'Expliquer une erreur', placeholder: 'Pourquoi ai-je me trompé ? Explique-moi simplement…' },
  { id: 'chapter', icon: '💬', label: 'Comprendre un chapitre', placeholder: 'Quelle est la différence entre… ? Donne-moi un exemple…' },
  { id: 'variant', icon: '🎲', label: 'Variante de QCM', placeholder: 'Propose une nouvelle question sur ce chapitre (facultatif : précise la notion).' },
  { id: 'writing', icon: '🗣️', label: 'Expression écrite', placeholder: 'Collez votre phrase ou votre paragraphe à corriger (écrit ou oral)…' },
  { id: 'plan', icon: '📅', label: 'Plan de révision', placeholder: 'Combien de temps as-tu aujourd’hui ? (ex. : 20 minutes)' },
  { id: 'free', icon: '🔎', label: 'Question libre', placeholder: 'Posez votre question sur le programme…' },
];

const PRIVATE_KEY = 'revisstl.ai.private.v1';
let ctx = null;
let toastFn = () => {};
let cfg = { ready: false, hasKey: false, keyMask: '', baseURL: '', model: '', provider: 'local', presets: {}, tasks: {} };
let task = 'mistake';
let chapterId = '';
let question = '';
let answer = null;
let busy = false;
let prefillQuestion = '';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const taskMeta = (id) => AI_TASKS.find((t) => t.id === id) || AI_TASKS[0];

function readPrivateCfg() {
  const bridge = window.RevisBridge;
  if (bridge?.getAiConfig) {
    try { return JSON.parse(bridge.getAiConfig() || 'null'); } catch { return null; }
  }
  // Ancienne APK sans pont natif : repli sur le stockage privé WebView.
  try { return JSON.parse(localStorage.getItem(PRIVATE_KEY) || 'null'); } catch { return null; }
}
function writePrivateCfg(value) {
  const bridge = window.RevisBridge;
  if (bridge?.saveAiConfig) { bridge.saveAiConfig(value ? JSON.stringify(value) : ''); return; }
  try { value ? localStorage.setItem(PRIVATE_KEY, JSON.stringify(value)) : localStorage.removeItem(PRIVATE_KEY); } catch {}
}

export function initAI(context, toast) {
  ctx = context;
  toastFn = toast || (() => {});
  const sel = $('#ai-provider');
  if (sel && !sel.dataset.bound) {
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => {
      const p = cfg.presets?.[sel.value];
      if (!p) return;
      if ($('#ai-baseurl')) $('#ai-baseurl').value = p.baseURL || '';
      if (p.model && $('#ai-model')) $('#ai-model').value = p.model;
      if ($('#ai-model')) $('#ai-model').placeholder = p.example ? `Ex. : ${p.example}` : 'Nom du modèle';
      if ($('#ai-provider-hint')) $('#ai-provider-hint').textContent = p.hint || '';
    });
  }
}

export async function refreshAIConfig() {
  if (!ctx?.online) {
    const priv = readPrivateCfg();
    cfg = {
      ready: !!(priv && priv.baseURL && priv.model),
      hasKey: !!(priv && priv.apiKey),
      keyMask: priv?.apiKey ? `${priv.apiKey.slice(0, 3)}••••${priv.apiKey.slice(-2)}` : '',
      baseURL: priv?.baseURL || '', model: priv?.model || '', provider: priv?.provider || 'custom',
      presets: {}, tasks: {}, configPath: 'réglages de cet appareil',
    };
    return cfg;
  }
  try {
    const r = await fetch('/api/ai/config');
    if (r.ok) cfg = await r.json();
  } catch {}
  return cfg;
}

function currentLevelLabel() {
  const lvl = ctx?.me?.level || 'terminale-stl';
  const list = Array.isArray(ctx?.levelRegistry) ? ctx.levelRegistry : (ctx?.levelRegistry?.levels || []);
  const found = list.find((l) => l.id === lvl);
  return found?.label || lvl;
}

function chapterNotes(ch) {
  if (!ch) return '';
  const fiches = (ctx?.ALL_FICHES || []).filter((f) => f.chapterId === ch.id).slice(0, 6);
  const fromFiches = fiches.flatMap((f) => [f.title, f.summary, ...(Array.isArray(f.points) ? f.points : [])]);
  const fromCards = (ctx?.ALL_CARDS || []).filter((c) => c.chapterId === ch.id && !String(c.id || '').startsWith('fc-q-')).slice(0, 4)
    .map((c) => `${c.question} : ${c.answer}`);
  const fromChapter = Array.isArray(ch.points) ? ch.points : (Array.isArray(ch.notes) ? ch.notes : []);
  return [...new Set([...fromFiches, ...fromCards, ...fromChapter].map((s) => String(s || '').trim()).filter(Boolean))]
    .map((s) => s.slice(0, 200)).join('\n').slice(0, 2400);
}

function videoLinksFor(chapterIdValue, q) {
  const idx = ctx?.VIDEO_INDEX?.chapters || {};
  const entry = idx[chapterIdValue] || (q ? idx[q.chapterId] : null);
  const links = Array.isArray(entry) ? entry : (entry?.videos || []);
  return links.slice(0, 2).map((v) => ({ title: v.title || 'Vidéo de remédiation', url: v.url || v.link }))
    .filter((v) => /^https?:\/\//i.test(v.url));
}

function contextFor(activeTask) {
  const ch = ctx?.chapterById?.(chapterId) || null;
  const mistakes = ctx?.openMistakes ? ctx.openMistakes(ctx.state) : [];
  const first = mistakes[0] || null;
  const q = first ? ctx.questionById?.(first.questionId) : null;
  const level = ctx?.me?.level || 'terminale-stl';
  let ctxChapter = ch;
  let ctxQuestion = q;
  if (activeTask === 'mistake' && !ctxChapter && q) ctxChapter = ctx.chapterById?.(q.chapterId) || null;
  return {
    level,
    levelLabel: currentLevelLabel(),
    subjectLabel: ctxChapter?.subjectLabel || ch?.subject || '',
    chapterTitle: ctxChapter?.title || '',
    notes: chapterNotes(ctxChapter),
    sourceUrl: ctxChapter?.sourceUrl || ctxChapter?.source || '',
    mistakeCount: mistakes.length,
    weakChapters: (() => {
      const ids = new Set(mistakes.map((m) => m.chapterId));
      return (ctx?.ALL_CHAPTERS || []).filter((c) => ids.has(c.id)).slice(0, 5).map((c) => c.title);
    })(),
    questionPrompt: ctxQuestion?.prompt || '',
    questionCorrect: ctxQuestion ? ctxQuestion.options?.[ctxQuestion.answer] : '',
    questionChosen: ctxQuestion && first ? ctxQuestion.options?.[first.chosenIndex] : '',
    questionExplanation: ctxQuestion?.explanation || '',
  };
}

function promptFor(activeTask, c) {
  if (activeTask === 'mistake' && c.questionPrompt) {
    return `Question : ${c.questionPrompt}\nMa réponse : ${c.questionChosen || '(inconnue)'}\nBonne réponse : ${c.questionCorrect}\nExplication de la base : ${c.questionExplanation}\nAide-moi à comprendre mon erreur sans me donner seulement la lettre.`;
  }
  if (activeTask === 'plan') {
    return `${question.trim() || 'Plan de révision pour aujourd’hui'} · ${c.mistakeCount} erreur(s) ouverte(s)${c.weakChapters.length ? ' · chapitres à renforcer : ' + c.weakChapters.join(', ') : ''}.`;
  }
  if (activeTask === 'variant') {
    return `${question.trim() || 'Nouvelle question d’entraînement'}${c.chapterTitle ? ' · chapitre : ' + c.chapterTitle : ''}`;
  }
  if (activeTask === 'chapter' && !question.trim() && c.chapterTitle) {
    return `Explique les notions essentielles du chapitre « ${c.chapterTitle} » avec un exemple simple.`;
  }
  return question.trim();
}

function localFallback(activeTask, c) {
  const fallbackChapter = (ctx?.ALL_QUESTIONS || []).find((q) => q.prompt === c.questionPrompt)?.chapterId || chapterId;
  const links = videoLinksFor(fallbackChapter, null);
  const videoBlock = links.length
    ? `\n\n▶ Vidéos de la base :\n${links.map((v) => `• ${v.title} — ${v.url}`).join('\n')}`
    : '';
  const source = c.sourceUrl ? `\n\nSource officielle : ${c.sourceUrl}` : '';
  if (activeTask === 'mistake' && c.questionPrompt) {
    return {
      mode: 'local',
      text: `**Question :** ${c.questionPrompt}\n**Votre réponse :** ${c.questionChosen || '—'}\n**Bonne réponse :** ${c.questionCorrect}\n\n**Explication de la base :** ${c.questionExplanation}${c.notes ? '\n\n**Notions du chapitre :**\n' + c.notes.split('\n').slice(0, 3).join('\n') : ''}${videoBlock}${source}\n\nUn modèle local ou une clé API permet une explication personnalisée étape par étape.`,
    };
  }
  if (activeTask === 'chapter' && c.chapterTitle) {
    return {
      mode: 'local',
      text: `**${c.chapterTitle}**\n${c.notes ? c.notes.split('\n').slice(0, 5).map((n) => '• ' + n).join('\n') : 'Aucune notion indexée pour ce chapitre.'}${videoBlock}${source}\n\nUn modèle local ou une clé API permet de poser une question libre sur ce chapitre.`,
    };
  }
  if (activeTask === 'variant') {
    const pool = (ctx?.ALL_QUESTIONS || []).filter((q) => !chapterId || q.chapterId === chapterId);
    const alt = pool[Math.floor(Math.random() * Math.max(1, pool.length))];
    if (!alt) return { mode: 'local', text: 'Aucune question disponible dans ce chapitre pour le moment.' };
    return {
      mode: 'local',
      text: `**Question d’entraînement**\n\n${alt.prompt}\n${alt.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}\n\n**Réponse :** ${'ABCD'[alt.answer]} — ${alt.explanation}${source}\n\nUn modèle local ou une clé API permet de générer des variantes inédites.`,
    };
  }
  if (activeTask === 'plan') {
    const mins = Number(String(question || '').match(/(\d{1,2})\s*min/)?.[1] || 20);
    const budget = Math.max(5, Math.min(60, mins));
    const share = (ratio) => Math.max(3, Math.round(budget * ratio));
    const steps = [];
    const mistakes = ctx?.openMistakes ? ctx.openMistakes(ctx.state) : [];
    const items = mistakes.slice(0, 3).map((m) => ctx?.chapterById?.(m.chapterId)?.title).filter(Boolean);
    const target = (ctx?.chapterById?.(chapterId)) || (ctx?.ALL_CHAPTERS || []).find((ch) => ch.level === c.level);
    if (mistakes.length) {
      steps.push(`**${share(mistakes.length ? 0.4 : 0)} min** : reprenez ${mistakes.length} erreur${mistakes.length > 1 ? 's' : ''} ouverte${mistakes.length > 1 ? 's' : ''}${items.length ? ' sur ' + items.join(', ') : ''} et refaites le QCM correspondant.`);
    }
    if (target) {
      const notes = chapterNotes(target);
      const firstNote = notes ? notes.split('\n')[0].slice(0, 90) : '';
      const extra = firstNote && firstNote.toLowerCase() !== String(target.title).toLowerCase() ? ` (${firstNote})` : '';
      steps.push(`**${share(mistakes.length ? 0.4 : 0.6)} min** : lisez les fiches de « ${target.title} »${extra}, puis répondez à un QCM sur ce chapitre.`);
    }
    const reviewCards = Object.values(ctx?.state?.cardReview || {}).filter((v) => v === 'review' || v === 'à revoir').length;
    if (reviewCards) {
      steps.push(`**${share(0.2)} min** : retournez ${Math.min(reviewCards, 6)} carte${reviewCards > 1 ? 's' : ''} mémoire marquée${reviewCards > 1 ? 's' : ''} « à revoir ».`);
    } else if (target && chapterNotes(target)) {
      steps.push(`**${share(0.2)} min** : reformulez avec vos mots les notions clés de « ${target.title} » puis vérifiez dans la fiche.`);
    }
    if (!steps.length) steps.push(`**${budget} min** : choisissez un chapitre de ${c.levelLabel} et lancez le premier QCM.`);
    const total = steps.reduce((sum, s) => sum + Number(s.match(/\*\*(\d+) min\*\*/)?.[1] || 0), 0);
    return {
      mode: 'local',
      text: `**Plan de révision · ${total} min · ${c.levelLabel}**${target ? '\nChapitre : ' + target.title : ''}\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nRéglage : un modèle local ou une clé API permet d’adapter ce plan à vos résultats détaillés.`,
    };
  }
  const terms = String(question || '').toLowerCase().match(/[a-zà-ÿ]{4,}/g) || [];
  const hits = (ctx?.ALL_FICHES || [])
    .filter((f) => terms.some((t) => String(f.title || f.text || '').toLowerCase().includes(t)))
    .slice(0, 3);
  return {
    mode: 'local',
    text: hits.length
      ? `**Fiches correspondantes**\n\n${hits.map((f) => `• **${f.title || f.text}**${f.source ? ' — ' + f.source : ''}`).join('\n')}\n\nUn modèle local ou une clé API permet une réponse rédigée sur mesure.`
      : `Aucune fiche correspondante trouvée dans la base de ${c.levelLabel}. Un modèle local ou une clé API permet une explication personnalisée.`,
  };
}

async function directCall(activeTask, c, prompt) {
  const priv = readPrivateCfg();
  if (!priv?.baseURL || !priv?.model) throw new Error('Assistant IA non configuré.');
  const base = priv.baseURL.replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (priv.apiKey) headers.Authorization = `Bearer ${priv.apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(priv.timeoutMs) || 45000);
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST', headers, signal: controller.signal,
      body: JSON.stringify({
        model: priv.model, temperature: Number(priv.temperature) || 0.3, max_tokens: 700,
        messages: [
          { role: 'system', content: `Tuteur francophone RévisFamille, niveau ${c.levelLabel}. Répondre en français, sous 180 mots, sans inventer de source. ${c.notes ? 'Notions : ' + c.notes.slice(0, 1500) : ''}` },
          { role: 'user', content: prompt },
        ],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data?.error?.message || `Erreur du modèle (${r.status})`);
    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('Réponse vide du modèle.');
    return { mode: 'ai', text, model: priv.model, provider: priv.provider || 'direct' };
  } finally { clearTimeout(timer); }
}

function renderText(raw) {
  return esc(raw).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
}

export function renderAI() {
  const root = $('#view-ai');
  if (!root || !ctx) return;
  const chips = AI_TASKS.map((t) => `<button type="button" class="chip ${task === t.id ? 'chip-active' : ''}" data-action="ai-task" data-task="${t.id}">${t.icon} ${esc(t.label)}</button>`).join('');
  const chapters = (ctx.ALL_CHAPTERS || []).slice(0, 400)
    .map((c) => `<option value="${esc(c.id)}" ${chapterId === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('');
  const status = cfg.ready
    ? `<span class="ai-status ai-ready">● ${cfg.hasKey ? 'Modèle connecté' : 'Modèle local prêt'}${cfg.model ? ' · ' + esc(cfg.model) : ''}</span>`
    : `<span class="ai-status ai-off">○ Aucun modèle : réponses depuis les cours officiels</span>`;
  const c = contextFor(task);
  root.innerHTML = `
    <div class="section-head">
      <div>
        <h1 id="ai-title">🤖 Assistant IA</h1>
        <p class="muted">Explications, variantes et plan de révision adaptés au programme de ${esc(currentLevelLabel())}, sur cet appareil.</p>
      </div>
    </div>
    <div class="ai-banner ${cfg.ready ? 'ai-ready' : 'ai-off'}">${status}<button type="button" class="btn btn-secondary btn-sm" data-action="ai-config">⚙️ ${cfg.ready ? 'Modifier le modèle' : 'Configurer un modèle'}</button></div>
    <div class="ai-hero" aria-label="Comment fonctionne l’assistant">
      <div class="ai-hero-icon" aria-hidden="true">🤖</div>
      <div class="ai-hero-body">
        <strong>Un tuteur en français, au rythme de ${esc(currentLevelLabel())}</strong>
        <p>Expliquez une erreur, comprenez un chapitre ou préparez un plan : les réponses s’appuient sur les cours officiels de la base, avec ou sans modèle IA.</p>
      </div>
      <span class="ai-hero-tag">🔒 Données sur cet appareil</span>
    </div>
    <div class="ai-layout">
      <div class="panel">
        <div class="filter-row ai-tasks" role="group" aria-label="Tâches de l’assistant">${chips}</div>
        <p class="ai-field-hint">Choisissez ce que vous voulez travailler, puis posez votre question.</p>
        <div class="ai-form">
          ${task === 'writing' ? '' : `<label class="field">${task === 'plan' ? 'Chapitre à travailler (facultatif)' : 'Chapitre (facultatif)'} <select id="ai-chapter"><option value="">Tout le programme de ${esc(currentLevelLabel())}</option>${chapters}</select></label>
          <p class="ai-field-hint">Laissez « Tout le programme » pour couvrir toutes les matières de ${esc(currentLevelLabel())}.</p>`}
          <label class="field">${task === 'plan' ? 'Votre temps disponible' : 'Votre question'} <textarea id="ai-question" rows="4" placeholder="${esc(taskMeta(task).placeholder)}">${esc(question)}</textarea></label>
          ${task === 'mistake' && c.questionPrompt ? `<p class="ai-context">Contexte : ${esc(c.questionPrompt.slice(0, 160))}</p>` : ''}
          <div class="setup-actions">
            <button type="button" class="btn btn-primary" data-action="ai-ask" ${busy ? 'disabled' : ''}>${busy ? 'Réponse en cours…' : '✨ Obtenir de l’aide'}</button>
            ${answer ? '<button type="button" class="btn btn-ghost" data-action="ai-clear">Effacer</button>' : ''}
          </div>
        </div>
      </div>
      <div class="panel ai-answer ${answer && answer.mode !== 'ai' ? 'ai-answer-local' : ''}" aria-live="polite">
        ${answer ? `<div class="ai-answer-head"><span class="ai-badge ${answer.mode === 'ai' ? 'ai-ready' : 'ai-off'}">${answer.mode === 'ai' ? '✨ ' + esc(answer.model || 'Modèle IA') : '📚 Réponse depuis la base'}</span>${answer.latencyMs ? `<span class="muted">${answer.latencyMs} ms</span>` : ''}</div><div class="ai-answer-body">${renderText(answer.text)}</div>` : `<p class="muted">Choisissez une tâche, posez votre question puis cliquez sur « Obtenir de l’aide ». Votre progression et vos clés restent sur cet appareil.</p>`}
      </div>
    </div>`;
}

export function renderAIConfigDialog() {
  const dlg = $('#ai-dialog');
  if (!dlg) return;
  const presets = Object.entries(cfg.presets || {}).map(([id, p]) => `<option value="${esc(id)}" ${cfg.provider === id ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
  $('#ai-provider').innerHTML = presets || '<option value="custom">Personnalisé</option>';
  const preset = cfg.presets?.[cfg.provider];
  $('#ai-provider-hint').textContent = preset?.hint || '';
  $('#ai-baseurl').value = cfg.baseURL || '';
  $('#ai-model').value = cfg.model || '';
  $('#ai-model').placeholder = preset?.example ? `Ex. : ${preset.example}` : 'Nom du modèle';
  $('#ai-key').value = '';
  $('#ai-key-status').textContent = cfg.hasKey ? `Clé enregistrée : ${cfg.keyMask} (laissez vide pour la conserver)` : 'Aucune clé enregistrée';
  const temp = Number(cfg.temperature ?? 0.3);
  const closest = [0.1, 0.3, 0.7].reduce((a, b) => Math.abs(b - temp) < Math.abs(a - temp) ? b : a, 0.3);
  $('#ai-temperature').value = String(closest);
  $('#ai-test-result').textContent = '';
  dlg.showModal();
}

function readAIForm() {
  return {
    provider: $('#ai-provider')?.value || 'custom',
    baseURL: $('#ai-baseurl')?.value.trim() || '',
    model: $('#ai-model')?.value.trim() || '',
    apiKey: $('#ai-key')?.value.trim() || '',
    temperature: Number($('#ai-temperature')?.value) || 0.3,
  };
}

export async function handleAIAction(action, el) {
  if (!action.startsWith('ai-')) return false;
  if (action === 'ai-config') { renderAIConfigDialog(); return true; }
  if (action === 'ai-close-config') { $('#ai-dialog')?.close(); return true; }
  if (action === 'ai-preset') return true;
  if (action === 'ai-test') {
    const out = $('#ai-test-result');
    out.textContent = 'Test en cours…';
    try {
      const form = readAIForm();
      if (!ctx?.online) { out.textContent = 'Le test nécessite le serveur local (computer). Sur tablette, cliquez sur « Enregistrer » puis « Obtenir de l’aide ».'; return true; }
      const r = await fetch('/api/ai/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await r.json();
      out.textContent = r.ok ? `✓ Connexion réussie (${data.latencyMs} ms) · ${data.model} : ${data.reply}` : `✗ ${data.error || 'Échec de la connexion'}`;
    } catch (err) { out.textContent = `✗ ${err.message}`; }
    return true;
  }
  if (action === 'ai-save-config') {
    try {
      const form = readAIForm();
      if (ctx?.online) {
        const r = await fetch('/api/ai/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Enregistrement impossible');
        cfg = data;
      } else {
        const prev = readPrivateCfg() || {};
        writePrivateCfg({ ...form, apiKey: form.apiKey || prev.apiKey || '' });
        await refreshAIConfig();
      }
      $('#ai-dialog')?.close();
      renderAI();
      toastFn('Configuration enregistrée sur cet appareil.');
    } catch (err) { toastFn(err.message); }
    return true;
  }
  if (action === 'ai-clear-key') {
    if (ctx?.online) {
      await fetch('/api/ai/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: '' }) });
      cfg = await refreshAIConfig();
    } else {
      const prev = readPrivateCfg() || {};
      writePrivateCfg({ ...prev, apiKey: '' });
      cfg = await refreshAIConfig();
    }
    renderAIConfigDialog(); renderAI();
    toastFn('Clé API supprimée de cet appareil.');
    return true;
  }
  if (action === 'ai-task') {
    task = el.dataset.task || 'mistake';
    question = '';
    answer = null;
    renderAI();
    return true;
  }
  if (action === 'ai-clear') { answer = null; question = ''; renderAI(); return true; }
  if (action === 'ai-ask') {
    const sel = $('#ai-chapter');
    if (sel) chapterId = sel.value;
    const ta = $('#ai-question');
    if (ta) question = ta.value.trim();
    const c = contextFor(task);
    const prompt = promptFor(task, c);
    if (!prompt && task !== 'plan' && task !== 'variant') { toastFn('Écrivez votre question.'); return true; }
    busy = true; answer = null; renderAI();
    try {
      if (cfg.ready && ctx?.online) {
        const r = await fetch('/api/ai/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ task, question: prompt, context: c }),
        });
        const data = await r.json();
        if (r.status === 409) answer = localFallback(task, c);
        else if (!r.ok) throw new Error(data.error || 'Erreur du modèle');
        else answer = { mode: 'ai', text: data.text, model: data.model, latencyMs: data.latencyMs };
      } else if (cfg.ready && !ctx?.online) {
        answer = await directCall(task, c, prompt);
      } else {
        answer = localFallback(task, c);
      }
    } catch (err) {
      answer = { mode: 'local', text: `**Mode local · sans IA**\n\n${err.message}\n\nLa base locale reste disponible : ${c.notes ? c.notes.split('\n').slice(0, 3).join('\n') : 'choisissez un chapitre pour afficher ses notions.'}` };
    } finally { busy = false; renderAI(); }
    return true;
  }
  return false;
}

export function prefillAI(t, chId, qText) {
  task = AI_TASKS.some((x) => x.id === t) ? t : 'mistake';
  chapterId = chId || '';
  question = qText || '';
  answer = null;
  prefillQuestion = question;
}
