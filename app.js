import { CHAPTERS, QUESTIONS, FICHES } from './data.js';
import {
  STORAGE_KEY, emptyState, normalizeState, applyAnswer, setMistakeMastered,
  removeMistake, toggleFicheReview, openMistakes, chapterStats, weakChapters,
  buildSession, exportJSON, importJSON,
} from './logic.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chapterById = (id) => CHAPTERS.find((c) => c.id === id);
const questionById = (id) => QUESTIONS.find((q) => q.id === id);
const ficheById = (id) => FICHES.find((f) => f.id === id);
const subjectLabel = (s) => (s === 'svt' ? 'SVT' : s === 'chimie' ? 'Chimie' : 'Toutes');
const diffBadge = (d) => `<span class="badge ${d === 'facile' ? 'badge-easy' : d === 'moyen' ? 'badge-mid' : 'badge-hard'}">${esc(d)}</span>`;
const chapterBadge = (id) => {
  const c = chapterById(id);
  return `<span class="badge ${c?.subject === 'chimie' ? 'badge-chimie' : 'badge-svt'}">${esc(c?.subject === 'chimie' ? 'Chimie' : 'SVT')}</span>`;
};
const pct = (r) => `${Math.round(r * 100)} %`;
const barClass = (r, attempts) => (attempts === 0 ? '' : r < 0.5 ? 'low' : r < 0.75 ? 'mid' : '');

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

let state = load();
let view = 'dashboard';
let session = null;
let mistakeFilter = 'open';
let ficheSubject = 'all';
let ficheReviewOnly = false;
let ficheQuery = '';
let toastTimer = null;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, exportJSON(state));
  } catch {
    toast('Enregistrement impossible : espace de stockage saturé. Exportez vos données.');
  }
  updateNav();
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

function updateNav() {
  $('#nav-mistake-count').textContent = String(openMistakes(state).length);
}

function setView(next) {
  view = next;
  $$('.tab').forEach((t) => {
    if (t.dataset.view === next) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${next}`; });
  render();
}

function render() {
  updateNav();
  if (view === 'dashboard') renderDashboard();
  else if (view === 'quiz') renderQuiz();
  else if (view === 'mistakes') renderMistakes();
  else if (view === 'fiches') renderFiches();
}

function renderDashboard() {
  const totalAnswers = state.answers.length;
  const correct = state.answers.filter((a) => a.correct).length;
  const globalRate = totalAnswers ? correct / totalAnswers : 0;
  const open = openMistakes(state).length;
  const reviewFiches = Object.keys(state.ficheReview).length;

  $('#hero-panel').innerHTML = totalAnswers === 0
    ? `<h3>Prêt pour la première séance ?</h3>
       <p class="muted">36 questions corrigées, 18 fiches de cours et un carnet d’erreurs qui se remplit tout seul.</p>
       <div class="hero-ring"><strong>0</strong><span>réponse enregistrée</span></div>`
    : `<h3>Votre maîtrise globale</h3>
       <div class="hero-ring"><strong>${pct(globalRate)}</strong><span>sur ${totalAnswers} réponses</span></div>
       <div class="bar ${barClass(globalRate, totalAnswers)}"><span style="width:${Math.round(globalRate * 100)}%"></span></div>
       <p class="muted">${open > 0 ? `${open} erreur${open > 1 ? 's' : ''} à revoir · bouton « Réviser mes faiblesses » prêt.` : 'Aucune erreur ouverte : bravo, continuez à entretenir vos acquis.'}</p>`;

  $('#stats-grid').innerHTML = [
    ['Réponses données', String(totalAnswers), ''],
    ['Taux de réussite', totalAnswers ? pct(globalRate) : '—', totalAnswers && globalRate >= 0.7 ? 'good' : ''],
    ['Erreurs à revoir', String(open), open > 0 ? 'bad' : 'good'],
    ['Fiches à revoir', String(reviewFiches), ''],
  ].map(([label, value, cls]) => `<div class="stat-tile"><div class="stat-label">${label}</div><div class="stat-value ${cls}">${value}</div></div>`).join('');

  const ranked = weakChapters(state, CHAPTERS, QUESTIONS);
  const tested = ranked.filter((x) => x.stats.attempts > 0);
  const toShow = (tested.length >= 3 ? tested : ranked).slice(0, 4);
  $('#weak-list').innerHTML = toShow.map(({ chapter, stats }) => `
    <div class="chapter-row">
      <div>
        <strong>${esc(chapter.title)}</strong>
        <div class="chapter-meta">${chapterBadge(chapter.id)} <span>${stats.attempts ? `Maîtrise ${pct(stats.rate)} (${stats.correct}/${stats.attempts})` : 'Pas encore testé'}</span>${stats.open ? `<span class="badge badge-open">${stats.open} erreur${stats.open > 1 ? 's' : ''} ouverte${stats.open > 1 ? 's' : ''}</span>` : ''}</div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="start-chapter" data-chapter="${esc(chapter.id)}">Réviser</button>
      <div class="bar ${barClass(stats.rate, stats.attempts)}"><span style="width:${Math.round(stats.rate * 100)}%"></span></div>
    </div>`).join('');

  $('#all-chapters').innerHTML = CHAPTERS.map((chapter) => {
    const s = chapterStats(state, chapter.id, QUESTIONS);
    return `<div class="chapter-card">
      <div class="chapter-meta">${chapterBadge(chapter.id)} <span>${s.totalQuestions} questions</span></div>
      <h3>${esc(chapter.title)}</h3>
      <p class="muted">${esc(chapter.subtitle)}</p>
      <div class="bar ${barClass(s.rate, s.attempts)}"><span style="width:${Math.round(s.rate * 100)}%"></span></div>
      <div class="chapter-card-foot"><span>${s.attempts ? pct(s.rate) : 'Non testé'}</span><button type="button" class="btn btn-ghost btn-sm" data-action="start-chapter" data-chapter="${esc(chapter.id)}">QCM →</button></div>
    </div>`;
  }).join('');
}

function startSession(list, label) {
  if (!list.length) {
    toast('Aucune question disponible pour cette sélection.');
    return;
  }
  session = { list, index: 0, answered: false, choiceIndex: null, correctCount: 0, label };
  setView('quiz');
}

function renderQuiz() {
  const setup = $('#quiz-setup');
  const run = $('#quiz-run');
  setup.hidden = Boolean(session);
  run.hidden = !session;

  if (!session) {
    const chapters = CHAPTERS.filter((c) => state.prefs.subject === 'all' || c.subject === state.prefs.subject);
    setup.innerHTML = `<div class="setup-grid">
        <div class="field"><label for="quiz-subject">Matière</label>
          <select id="quiz-subject"><option value="all" ${state.prefs.subject === 'all' ? 'selected' : ''}>SVT et Chimie</option><option value="svt" ${state.prefs.subject === 'svt' ? 'selected' : ''}>SVT</option><option value="chimie" ${state.prefs.subject === 'chimie' ? 'selected' : ''}>Chimie</option></select>
        </div>
        <div class="field"><label for="quiz-chapter">Chapitre</label>
          <select id="quiz-chapter"><option value="all">Tous les chapitres</option>${chapters.map((c) => `<option value="${esc(c.id)}" ${state.prefs.chapterId === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
        </div>
        <div class="field"><label for="quiz-limit">Nombre de questions</label>
          <select id="quiz-limit"><option value="5">5 questions</option><option value="10" selected>10 questions</option><option value="20">20 questions</option><option value="36">Toutes (36)</option></select>
        </div>
      </div>
      <div class="setup-actions">
        <button type="button" class="btn btn-primary" data-action="start-filtered">Commencer le QCM</button>
        <button type="button" class="btn btn-secondary" data-action="start-weak">Réviser mes faiblesses</button>
        <button type="button" class="btn btn-secondary" data-action="start-mistakes" ${openMistakes(state).length ? '' : 'disabled'}>Refaire mes erreurs (${openMistakes(state).length})</button>
      </div>`;
    return;
  }

  if (session.index >= session.list.length) {
    const score = session.correctCount;
    const total = session.list.length;
    const missed = session.list.filter((q) => state.mistakes[q.id]?.status === 'open');
    run.innerHTML = `<div class="quiz-card">
      <p class="eyebrow">Séance terminée</p>
      <h2>${score} bonne${score > 1 ? 's' : ''} réponse${score > 1 ? 's' : ''} sur ${total} · ${pct(score / total)}</h2>
      <p class="muted">${missed.length ? `${missed.length} erreur${missed.length > 1 ? 's' : ''} ajoutée${missed.length > 1 ? 's' : ''} au carnet. Le tableau de bord montre vos chapitres à renforcer.` : 'Aucune erreur ouverte : vos acquis sont à jour.'}</p>
      <div class="hero-actions" style="margin-top:18px">
        <button type="button" class="btn btn-primary" data-action="go-dashboard">Voir mes lacunes</button>
        <button type="button" class="btn btn-secondary" data-action="start-mistakes" ${openMistakes(state).length ? '' : 'disabled'}>Refaire mes erreurs</button>
        <button type="button" class="btn btn-secondary" data-action="quit-session">Nouveau QCM</button>
      </div>
    </div>`;
    return;
  }

  const q = session.list[session.index];
  const chosen = session.choiceIndex;
  const correct = chosen === q.answer;
  run.innerHTML = `<div class="quiz-card">
    <div class="quiz-top">
      <div class="chapter-meta">${chapterBadge(q.chapterId)} <span>${esc(chapterById(q.chapterId)?.title || q.chapterId)}</span> ${diffBadge(q.difficulty)}</div>
      <span class="quiz-progress">Question ${session.index + 1} / ${session.list.length}${session.label ? ` · ${esc(session.label)}` : ''}</span>
    </div>
    <h2 class="quiz-question">${esc(q.prompt)}</h2>
    <div class="options" role="group" aria-label="Réponses proposées">
      ${q.options.map((opt, i) => {
        let cls = '';
        if (session.answered) {
          if (i === q.answer) cls = 'correct';
          else if (i === chosen) cls = 'wrong';
        }
        return `<button type="button" class="option ${cls}" data-action="choose" data-index="${i}" ${session.answered ? 'disabled' : ''}>
          <span class="option-key" aria-hidden="true">${i + 1}</span><span>${esc(opt)}</span>
        </button>`;
      }).join('')}
    </div>
    ${session.answered ? `<div class="feedback ${correct ? '' : 'wrong'}" role="status">
      <strong>${correct ? 'Bonne réponse.' : `Réponse incorrecte — la bonne réponse est « ${esc(q.options[q.answer])} ».`}</strong>
      <p>${esc(q.explanation)}</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="next-question">${session.index + 1 === session.list.length ? 'Voir le bilan' : 'Question suivante'}</button>
    </div>` : ''}
  </div>`;
}

function renderMistakes() {
  $('#mistake-filters').innerHTML = [['open', 'À revoir'], ['mastered', 'Maîtrisées'], ['all', 'Toutes']]
    .map(([k, label]) => `<button type="button" class="chip ${mistakeFilter === k ? 'chip-active' : ''}" data-mistake-filter="${k}">${label}</button>`).join('');
  const open = openMistakes(state).length;
  $('#mistake-actions').innerHTML = `<button type="button" class="btn btn-primary btn-sm" data-action="start-mistakes" ${open ? '' : 'disabled'}>Refaire les erreurs ouvertes (${open})</button>`;

  const rows = Object.values(state.mistakes)
    .filter((m) => mistakeFilter === 'all' || m.status === mistakeFilter)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  if (!rows.length) {
    $('#mistake-list').innerHTML = `<div class="empty"><h3>${mistakeFilter === 'open' ? 'Aucune erreur ouverte' : 'Aucune erreur ici'}</h3><p>${mistakeFilter === 'open' ? 'Chaque erreur de QCM apparaît ici automatiquement, avec son explication.' : 'Répondez à un QCM pour alimenter votre carnet.'}</p><button type="button" class="btn btn-primary" data-action="go-quiz">Faire un QCM</button></div>`;
    return;
  }
  $('#mistake-list').innerHTML = rows.map((m) => {
    const q = questionById(m.questionId);
    if (!q) return '';
    const isOpen = m.status === 'open';
    return `<article class="card">
      <div class="card-head">
        <div class="chapter-meta">${chapterBadge(m.chapterId)} <span>${esc(chapterById(m.chapterId)?.title || m.chapterId)}</span> <span class="badge ${isOpen ? 'badge-open' : 'badge-mastered'}">${isOpen ? 'À revoir' : 'Maîtrisée'}</span></div>
        <span class="muted" style="font-size:0.8rem">${m.attempts} tentative${m.attempts > 1 ? 's' : ''}</span>
      </div>
      <h3>${esc(q.prompt)}</h3>
      <div class="answer-lines">
        <div><strong>Votre réponse :</strong> ${esc(q.options[m.chosenIndex] ?? '—')}</div>
        <div><strong>Bonne réponse :</strong> ${esc(q.options[q.answer])}</div>
      </div>
      <p class="explanation">${esc(q.explanation)}</p>
      <div class="row-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-mastered" data-id="${esc(m.questionId)}" data-mastered="${!isOpen}">${isOpen ? 'Marquer maîtrisée' : 'Rouvrir'}</button>
        <button type="button" class="btn btn-ghost btn-sm danger" data-action="delete-mistake" data-id="${esc(m.questionId)}">Supprimer</button>
      </div>
    </article>`;
  }).join('');
}

function renderFiches() {
  $('#fiche-filters').innerHTML = [
    ['all', 'Toutes'], ['svt', 'SVT'], ['chimie', 'Chimie'],
  ].map(([k, label]) => `<button type="button" class="chip ${ficheSubject === k && !ficheReviewOnly ? 'chip-active' : ''}" data-fiche-subject="${k}">${label}</button>`)
    .join('') + `<button type="button" class="chip ${ficheReviewOnly ? 'chip-active' : ''}" data-fiche-review="1">À revoir</button>`;

  const q = ficheQuery.trim().toLowerCase();
  const list = FICHES.filter((f) => {
    const c = chapterById(f.chapterId);
    if (ficheSubject !== 'all' && c?.subject !== ficheSubject) return false;
    if (ficheReviewOnly && !state.ficheReview[f.id]) return false;
    if (!q) return true;
    return [f.title, f.summary, ...f.points, c?.title].join(' ').toLowerCase().includes(q);
  });
  if (!list.length) {
    $('#fiche-list').innerHTML = `<div class="empty"><h3>Aucune fiche trouvée</h3><p>Essayez un autre mot-clé ou retirez un filtre.</p></div>`;
    return;
  }
  $('#fiche-list').innerHTML = list.map((f) => {
    const flagged = Boolean(state.ficheReview[f.id]);
    return `<article class="card">
      <div class="card-head">
        <div class="chapter-meta">${chapterBadge(f.chapterId)} <span>${esc(chapterById(f.chapterId)?.title || f.chapterId)}</span></div>
        <button type="button" class="chip ${flagged ? 'chip-active' : ''}" data-action="toggle-fiche" data-id="${esc(f.id)}">${flagged ? 'À revoir ✓' : 'Marquer à revoir'}</button>
      </div>
      <h3>${esc(f.title)}</h3>
      <p class="muted">${esc(f.summary)}</p>
      <ul class="fiche-points">${f.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </article>`;
  }).join('');
}

function exportData() {
  const blob = new Blob([exportJSON(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'revisbiochim-progression.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Progression exportée en JSON.');
}

document.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) { setView(tab.dataset.view); return; }

  const filter = e.target.closest('[data-mistake-filter]');
  if (filter) { mistakeFilter = filter.dataset.mistakeFilter; renderMistakes(); return; }

  const fSub = e.target.closest('[data-fiche-subject]');
  if (fSub) { ficheSubject = fSub.dataset.ficheSubject; ficheReviewOnly = false; renderFiches(); return; }

  const fRev = e.target.closest('[data-fiche-review]');
  if (fRev) { ficheReviewOnly = !ficheReviewOnly; renderFiches(); return; }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === 'go-quiz') { session = null; setView('quiz'); }
  else if (action === 'go-dashboard') { session = null; setView('dashboard'); }
  else if (action === 'quit-session') { session = null; renderQuiz(); }
  else if (action === 'start-filtered') {
    const subject = $('#quiz-subject').value;
    const chapterId = $('#quiz-chapter').value;
    const limit = Number($('#quiz-limit').value);
    state = { ...state, prefs: { ...state.prefs, subject, chapterId } };
    save();
    startSession(buildSession(state, QUESTIONS, CHAPTERS, { mode: 'all', subject, chapterId, limit }), subjectLabel(subject));
  } else if (action === 'start-weak') {
    startSession(buildSession(state, QUESTIONS, CHAPTERS, { mode: 'weak', limit: 10 }), 'Faiblesses');
  } else if (action === 'start-mistakes') {
    startSession(buildSession(state, QUESTIONS, CHAPTERS, { mode: 'mistakes', limit: 30 }), 'Mes erreurs');
  } else if (action === 'start-chapter') {
    startSession(buildSession(state, QUESTIONS, CHAPTERS, { mode: 'all', chapterId: btn.dataset.chapter, limit: 30 }), chapterById(btn.dataset.chapter)?.title);
  } else if (action === 'choose' && session && !session.answered) {
    const q = session.list[session.index];
    const idx = Number(btn.dataset.index);
    session.choiceIndex = idx;
    session.answered = true;
    if (idx === q.answer) session.correctCount += 1;
    state = applyAnswer(state, q, idx);
    save();
    renderQuiz();
  } else if (action === 'next-question' && session) {
    session.index += 1;
    session.answered = false;
    session.choiceIndex = null;
    renderQuiz();
  } else if (action === 'toggle-mastered') {
    state = setMistakeMastered(state, btn.dataset.id, btn.dataset.mastered === 'true');
    save();
    renderMistakes();
  } else if (action === 'delete-mistake') {
    state = removeMistake(state, btn.dataset.id);
    save();
    renderMistakes();
  } else if (action === 'toggle-fiche') {
    state = toggleFicheReview(state, btn.dataset.id);
    save();
    renderFiches();
  } else if (action === 'export') {
    exportData();
  } else if (action === 'import') {
    $('#import-file').click();
  } else if (action === 'reset') {
    $('#confirm-dialog').showModal();
  } else if (action === 'cancel-reset') {
    $('#confirm-dialog').close();
  } else if (action === 'confirm-reset') {
    state = emptyState();
    session = null;
    save();
    $('#confirm-dialog').close();
    setView('dashboard');
    toast('Progression réinitialisée.');
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'quiz-subject') {
    state = { ...state, prefs: { ...state.prefs, subject: e.target.value, chapterId: 'all' } };
    save();
    renderQuiz();
  } else if (e.target.id === 'quiz-chapter') {
    state = { ...state, prefs: { ...state.prefs, chapterId: e.target.value } };
    save();
  } else if (e.target.id === 'import-file') {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        state = importJSON(text);
        session = null;
        save();
        render();
        toast('Progression importée.');
      } catch (err) {
        toast(err.message);
      }
    });
    e.target.value = '';
  }
});

$('#fiche-search').addEventListener('input', (e) => {
  ficheQuery = e.target.value;
  renderFiches();
});

document.addEventListener('keydown', (e) => {
  if (!session || view !== 'quiz' || session.answered || session.index >= session.list.length) return;
  if (e.target.matches('input, select, textarea')) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 4) {
    const q = session.list[session.index];
    if (n <= q.options.length) {
      session.choiceIndex = n - 1;
      session.answered = true;
      if (session.choiceIndex === q.answer) session.correctCount += 1;
      state = applyAnswer(state, q, session.choiceIndex);
      save();
      renderQuiz();
    }
  }
});

render();
