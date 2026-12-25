import { CHAPTERS as BASE_CHAPTERS, QUESTIONS as BASE_QUESTIONS, FICHES as BASE_FICHES } from './data.js';
import { STL_QUESTIONS } from './kb/stl-questions.js';
import * as kbModule from './kb/kb-data.js';
import { AUTO_QUESTIONS as AUTO_QCM_INITIAL } from './kb/qcm-auto.js';
import { VIDEO_INDEX as VIDEO_INDEX_INITIAL } from './kb/videos-data.js';
import { generateAutoQuestions, normalizeQcmConfig } from './kb/qcm-gen.mjs';
import { GROUNDS, PACES, COURT, buildCases, judgeCase, courtProgress } from './court.js';
import {
  STORAGE_KEY, emptyState, normalizeState, applyAnswer, setMistakeMastered,
  removeMistake, toggleFicheReview, openMistakes, chapterStats, weakChapters,
  buildSession, questionsForChapter, moduleOf, exportJSON, importJSON,
} from './logic.js';
import {
  stateKey, cardsKey, qcmKey, progressKey, loadProfiles, activeProfile, selectProfile,
  createProfile, updateProfile, deleteProfile, migrateLegacy, loadLevels,
  addCustomLevel, FALLBACK_LEVELS,
} from './profiles.js';
import { initAI, renderAI, handleAIAction, refreshAIConfig, prefillAI } from './ai.js';
import {
  emptyProgress, normalizeProgress, awardXP, levelOf, xpForLevel, titleOf,
  checkBadges, getAchievements, setAchievements, exportProgress, importProgress,
} from './progression.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (r) => `${Math.round(r * 100)} %`;
const barClass = (r, attempts) => (attempts === 0 ? '' : r < 0.5 ? 'low' : r < 0.75 ? 'mid' : '');
const diffBadge = (d) => `<span class="badge ${d === 'facile' ? 'badge-easy' : d === 'moyen' ? 'badge-mid' : 'badge-hard'}">${esc(d)}</span>`;

const STL_TRACKS = [
  { id: 'all', label: 'Tout' },
  { id: 'stl-S', label: 'STL · S Concepts' },
  { id: 'stl-T', label: 'STL · T Labo' },
  { id: 'stl-L', label: 'STL · L Projet & risques' },
  { id: 'stl-P1', label: '1re STL (prérequis)' },
  { id: 'svt-web', label: 'Vive les SVT' },
  { id: 'tronc-commun', label: 'Tronc commun' },
];
const tracksForLevel = (level, chapters = []) => {
  if (!level || level === 'terminale-stl') return STL_TRACKS;
  const byTrack = new Map();
  for (const c of chapters) {
    if (c.track === 'personnel') continue;
    if (!byTrack.has(c.track)) byTrack.set(c.track, c.subjectLabel || c.subject || c.track);
  }
  return [{ id: 'all', label: 'Tout' }, ...[...byTrack].map(([id, label]) => ({ id, label }))];
};
const trackLabel = (id) => {
  const hit = STL_TRACKS.find((t) => t.id === id);
  if (hit) return hit.label;
  const ch = ALL_CHAPTERS.find((c) => c.track === id);
  return ch?.subjectLabel || ch?.subject || id;
};
const levelOfChapter = (c) => c?.level
  || (String(c?.id || '').startsWith('6e-') ? '6e'
    : String(c?.id || '').startsWith('2nde-') ? '2nde' : 'terminale-stl');

function trackOf(ch) {
  const id = String(ch.id || '');
  // Official S/T/L codes are authoritative; generated KB metadata may tag them all stl-S.
  if (/^stl-s\d/i.test(id)) return 'stl-S';
  if (/^stl-t\d/i.test(id)) return 'stl-T';
  if (/^stl-l\d/i.test(id)) return 'stl-L';
  if (/^stl-p1/i.test(id)) return 'stl-P1';
  if (/^stl-ch/i.test(id)) return 'chimie';
  if (/^stl-svt/i.test(id)) return 'svt-web';
  if (ch.track) return ch.track;
  if (/^(web-|pdf-)/i.test(id)) return 'svt-web';
  if (/^perso-/i.test(id)) return 'personnel';
  return 'tronc-commun';
}

migrateLegacy();
let levelRegistry = null;
let profiles = loadProfiles();
let me = activeProfile(profiles);
const activeId = () => me?.id || 'terminale-stl';

let KB = kbModule.KNOWLEDGE_BASE;
let qcmConfig = (() => {
  try { return normalizeQcmConfig(JSON.parse(localStorage.getItem(qcmKey(activeId())) || '{}')); }
  catch { return normalizeQcmConfig({}); }
})();
let AUTO_QCM = generateAutoQuestions(KB, qcmConfig);
let VIDEO_INDEX = VIDEO_INDEX_INITIAL;
let ALL_CHAPTERS = [], ALL_QUESTIONS = [], ALL_FICHES = [], ALL_CARDS = [];
const chapterById = (id) => ALL_CHAPTERS.find((c) => c.id === id);

const STOP_WORDS = new Set(['avec', 'dans', 'pour', 'sans', 'sur', 'par', 'des', 'les', 'une', 'est', 'sont', 'que', 'qui', 'son', 'ses', 'cette', 'ces', 'aux', 'plus', 'comme', 'entre', 'lors', 'avant', 'apres', 'chez', 'dont', 'elle', 'ils', 'ont', 'été', 'etre', 'faire', 'donc', 'alors', 'ainsi', 'tout', 'tous', 'toute', 'toutes', 'chaque', 'quel', 'quelle', 'quels', 'quelles', 'leur', 'leurs', 'mais', 'être', 'ainsi', 'peut', 'peuvent', 'différent', 'différente', 'autre', 'autres']);
const wordsOf = (s) => (String(s || '').toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []).filter((w) => !STOP_WORDS.has(w));

function composeCatalog() {
  const map = new Map();
  for (const c of BASE_CHAPTERS) map.set(c.id, { ...c, track: trackOf(c) });
  for (const c of KB.chapters || []) map.set(c.id, { ...c, track: trackOf(c) });

  // Official S/T/L chapters are fine-grained (S3.2, T9.1) while the curated QCM
  // bank is tagged at module level (stl-s3). Assign each question to the best
  // matching sub-section by title keywords, balancing sub-sections with no hit.
  const subByParent = new Map();
  const subWords = new Map();
  for (const c of map.values()) {
    const parent = moduleOf(c.id);
    if (parent === c.id) continue;
    if (!subByParent.has(parent)) subByParent.set(parent, []);
    subByParent.get(parent).push(c);
    subWords.set(c.id, new Set(wordsOf(c.title.replace(/^[STLTP]\d+(?:\.\d+)?\s*[—–-]?/, ''))));
  }
  for (const list of subByParent.values()) list.sort((a, b) => a.id.localeCompare(b.id, 'fr'));

  const groups = new Map();
  const remapped = [];
  for (const q of [...STL_QUESTIONS, ...BASE_QUESTIONS, ...AUTO_QCM]) {
    const parent = moduleOf(q.chapterId);
    // Auto-generated QCM are already anchored to a fine-grained official chapter.
    if (parent !== q.chapterId || !subByParent.has(parent)) { remapped.push(q); continue; }
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(q);
  }
  for (const [parent, list] of groups) {
    const subs = subByParent.get(parent);
    const scored = list.map((q) => {
      const qw = new Set(wordsOf(`${q.prompt} ${q.options.join(' ')} ${q.explanation}`));
      return { q, scores: subs.map((s) => {
        let score = 0;
        for (const w of subWords.get(s.id) || []) if (qw.has(w)) score += 1;
        return score;
      }) };
    });
    const taken = new Set();
    const pick = (idx) => {
      let best = null;
      let bestScore = -1;
      for (const item of scored) {
        if (taken.has(item.q.id) || item.scores[idx] <= bestScore) continue;
        best = item; bestScore = item.scores[idx];
      }
      if (best) taken.add(best.q.id);
      return best;
    };
    // Garantit d'abord une question par sous-section, puis répartit le reste par pertinence.
    for (let idx = 0; idx < subs.length; idx++) {
      const item = pick(idx);
      if (item) remapped.push({ ...item.q, chapterId: subs[idx].id });
    }
    for (const item of scored) {
      if (taken.has(item.q.id)) continue;
      let bestIdx = 0;
      for (let idx = 1; idx < subs.length; idx++) if (item.scores[idx] > item.scores[bestIdx]) bestIdx = idx;
      remapped.push({ ...item.q, chapterId: subs[bestIdx].id });
    }
  }

  for (const q of remapped) {
    if (!map.has(q.chapterId)) {
      const code = q.chapterId.replace(/^stl-/, '').toUpperCase();
      const OFFICIAL_MODULE_TITLES = {
        'S1': 'Enzymes et voies métaboliques', 'S2': 'Immunité cellulaire et moléculaire',
        'S3': 'Propriétés de l’ADN et réplication',
        'S4': 'Microorganismes et domaines d’application des biotechnologies',
        'T1': 'Observer la diversité du vivant', 'T2': 'Cultiver des micro-organismes',
        'T3': 'Caractériser pour identifier', 'T4': 'Dénombrer les micro-organismes',
        'T5': 'Préparer des solutions', 'T6': 'Détecter les biomolécules',
        'T7': 'Extraire et séparer', 'T8': 'Dosage des biomolécules',
        'T9': 'Technologies de l’ADN', 'T10': 'Technologies cellulaires végétales',
        'L1': 'Démarche de projet', 'L2': 'Prévention des risques', 'L3': 'Résultats de mesure fiables',
        'P1': 'Prérequis de Première STL — biochimie et physiologie',
        'CH': 'Chimie et physique pour la STL — pH, cinétique, tampons',
        'SVT': 'Compléments SVT — génétique et biodiversité',
      };
      map.set(q.chapterId, {
        id: q.chapterId, subject: q.chapterId.startsWith('stl-ch') ? 'chimie' : 'svt',
        track: trackOf({ id: q.chapterId }),
        title: `${code} — ${OFFICIAL_MODULE_TITLES[code] || 'Module STL'}`,
        subtitle: 'Programme officiel Terminale STL · BO spécial n°8 du 25 juillet 2019',
        source: 'https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl',
      });
    }
  }
  const fullChapters = [...map.values()];
  const fullFiches = [...(KB.fiches || []), ...BASE_FICHES];
  // Cartes substantielles : définitions extraites + QCM corrigés reconvertis en questions de rappel.
  const fullCards = [
    ...(KB.cards || []),
    ...remapped.map((q) => ({
      id: 'fc-q-' + q.id, chapterId: q.chapterId, ficheId: null,
      question: q.prompt,
      answer: `${q.options[q.answer]} — ${q.explanation}`,
      source: fullChapters.find((c) => c.id === q.chapterId)?.source || 'https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl',
    })),
  ];
  // Chaque élève ne voit que le catalogue de son niveau (6e, 2nde, Terminale STL),
  // plus ses notes personnelles. Le profil Terminale STL conserve exactement l'ancien périmètre.
  const level = me?.level || 'terminale-stl';
  ALL_CHAPTERS = fullChapters.filter((c) => c.track === 'personnel' || levelOfChapter(c) === level);
  const allowed = new Set(ALL_CHAPTERS.map((c) => c.id));
  ALL_QUESTIONS = remapped.filter((q) => allowed.has(q.chapterId));
  ALL_FICHES = fullFiches.filter((f) => allowed.has(f.chapterId));
  ALL_CARDS = fullCards.filter((c) => allowed.has(c.chapterId));
  const kbCount = $('#nav-kb-count');
  if (kbCount) kbCount.textContent = String(ALL_FICHES.length);
}
const FICHE_FILTERS_STL = $('#fiche-filters')?.innerHTML || '';
const CARD_FILTERS_STL = $('#card-filters')?.innerHTML || '';
function syncLevelFilters() {
  const isStl = !me?.level || me.level === 'terminale-stl';
  const list = tracksForLevel(me?.level, ALL_CHAPTERS);
  const ff = $('#fiche-filters');
  if (ff) ff.innerHTML = isStl ? FICHE_FILTERS_STL
    : list.map((t) => `<button type="button" class="chip ${ficheTrack === t.id ? 'chip-active' : ''}" data-fiche-track="${esc(t.id)}">${esc(t.label)}</button>`).join('')
      + '<button type="button" class="chip" data-fiche-review="1">À revoir</button>';
  const cf = $('#card-filters');
  if (cf) cf.innerHTML = isStl ? CARD_FILTERS_STL
    : list.map((t) => `<button type="button" class="chip ${cardTrack === t.id ? 'chip-active' : ''}" data-card-track="${esc(t.id)}">${esc(t.label)}</button>`).join('')
      + '<button type="button" class="chip" data-card-track="personnel">Mes notes</button>';
}
composeCatalog();

const questionById = (id) => ALL_QUESTIONS.find((q) => q.id === id);
const chapterBadge = (id) => {
  const c = chapterById(id);
  return `<span class="badge ${c?.subject === 'chimie' ? 'badge-chimie' : 'badge-svt'}">${esc(c?.subject === 'chimie' ? 'Chimie' : 'Bio/SVT')}</span>`;
};

function load() {
  try {
    const raw = localStorage.getItem(stateKey(activeId()));
    return raw ? normalizeState(JSON.parse(raw)) : emptyState();
  } catch { return emptyState(); }
}
let state = load();
function loadProgress() {
  try { return checkBadges(normalizeProgress(JSON.parse(localStorage.getItem(progressKey(activeId())) || '{}'))); }
  catch { return emptyProgress(); }
}
let progress = loadProgress();
function saveProgress() {
  try { localStorage.setItem(progressKey(activeId()), exportProgress(progress)); }
  catch (err) { console.error('saveProgress failed:', err); }
}
function gainXP(reason, amount) {
  const rules = getAchievements().xpRules || {};
  const r = awardXP(progress, amount !== undefined ? amount : (rules[reason] || 0), reason);
  progress = r.progress;
  saveProgress();
  renderProfileBar();
  if (view === 'dashboard') renderGrowthPanel();
  if (r.leveledUp) toast(`⭐ Niveau ${levelOf(progress.xp)} atteint : ${titleOf(levelOf(progress.xp))} !`);
  else if (r.newBadges.length) {
    const b = (getAchievements().badges || []).find((x) => x.id === r.newBadges[0]);
    if (b) toast(`🏅 Nouveau badge : ${b.label}`);
  }
  return r;
}
let quizTrack = (() => { try { return localStorage.getItem(`revisstl.track.v1.${activeId()}`) || 'all'; } catch { return 'all'; } })();
let quizLimit = (() => { try { return Number(localStorage.getItem(`revisstl.limit.v1.${activeId()}`)) || 10; } catch { return 10; } })();
let view = 'dashboard';
let session = null;
let mistakeFilter = 'open';
let ficheTrack = 'all';
let ficheReviewOnly = false;
let ficheQuery = '';
let ficheLimit = 48;
let sourceLimit = 8;
let cardTrack = 'all';
let cardIndex = 0;
let cardFlipped = false;
let cardQueue = [];
let pendingImport = null;
let pendingProgress = null;
let toastTimer = null;
let syncTimer = null;
let courtTimer = null;
let court = null;
let courtTrack = 'all';
let courtPace = 'libre';
let courtLimit = COURT.caseCount;
let courtSeed = 2026;
let online = false;
syncLevelFilters();

function cardProgress() {
  try { return JSON.parse(localStorage.getItem(cardsKey(activeId())) || '{}'); }
  catch { return {}; }
}
function saveCardProgress(p) {
  try { localStorage.setItem(cardsKey(activeId()), JSON.stringify(p)); } catch {}
}

function save() {
  try { localStorage.setItem(stateKey(activeId()), exportJSON(state)); }
  catch { toast('Enregistrement impossible : espace saturé. Exportez vos données.'); }
  updateNav();
}
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4800);
}
function updateNav() {
  $('#nav-mistake-count').textContent = String(openMistakes(state).length);
}

function renderProfileBar() {
  const bar = $('#profile-bar');
  if (!bar) return;
  const lv = levelOf(progress.xp);
  const lo = xpForLevel(lv), hi = xpForLevel(lv + 1);
  const ratio = lv >= 20 ? 100 : Math.max(0, Math.min(100, Math.round((progress.xp - lo) / Math.max(1, hi - lo) * 100)));
  const levelNames = Object.fromEntries(loadLevels(undefined, levelRegistry).map((l) => [l.id, l.label]));
  const optionLabel = (p) => {
    const short = (levelNames[p.level] || p.level).split('·')[0].trim();
    return p.name.toLowerCase().startsWith(short.toLowerCase()) ? p.name : `${p.name} · ${short}`;
  };
  bar.innerHTML = `<label class="profile-label" for="profile-select">Élève</label>
    <select id="profile-select" class="profile-picker" aria-label="Élève actif">${profiles.map((p) =>
      `<option value="${esc(p.id)}" ${p.id === activeId() ? 'selected' : ''}>${esc(p.icon)} ${esc(optionLabel(p))}</option>`).join('')}</select>
    <button type="button" class="profile-manage" data-action="manage-profiles">👤 Profils</button>
    <span class="profile-xp" title="${esc(titleOf(lv))} · ${progress.xp} XP">⭐ Niv. ${lv} <span class="bar"><span style="width:${ratio}%"></span></span> ${lv < 20 ? `${progress.xp - lo}/${hi - lo}` : progress.xp} XP</span>`;
}

function renderGrowthPanel() {
  const el = $('#growth-panel');
  if (!el) return;
  const lv = levelOf(progress.xp);
  const lo = xpForLevel(lv), hi = xpForLevel(lv + 1);
  const ratio = lv >= 20 ? 100 : Math.max(0, Math.min(100, Math.round((progress.xp - lo) / Math.max(1, hi - lo) * 100)));
  const badges = getAchievements().badges || [];
  const earned = new Set(progress.badges);
  el.innerHTML = `<div class="growth-level" aria-label="Niveau ${lv}">${lv}</div>
    <div class="growth-main">
      <h3>${esc(me?.icon || '🎒')} ${esc(me?.name || '')} · ${esc(titleOf(lv))}</h3>
      <p>${esc(loadLevels(undefined, levelRegistry).find((l) => l.id === me?.level)?.label || me?.level || '')} · ${progress.xp} XP${lv < 20 ? ` · ${Math.max(0, hi - progress.xp)} XP avant le niveau ${lv + 1}` : ' · niveau maximal'}</p>
      <div class="bar ${ratio < 40 ? 'low' : ''}" aria-hidden="true"><span style="width:${ratio}%"></span></div>
    </div>
    <div class="growth-badges" aria-label="Badges">${badges.slice(0, 6).map((b) =>
      `<span class="badge-medal ${earned.has(b.id) ? '' : 'locked'}" title="${esc(b.desc)}">${earned.has(b.id) ? '' : '🔒 '}${esc(b.icon)} ${esc(b.label)}</span>`).join('')}</div>`;
}

function renderProfileDialog() {
  const list = $('#profile-list');
  const sel = $('#profile-level');
  const levels = loadLevels(undefined, levelRegistry);
  if (sel) sel.innerHTML = levels.map((l) => `<option value="${esc(l.id)}">${esc(l.label)}</option>`).join('');
  if (!list) return;
  const levelLabels = Object.fromEntries(levels.map((l) => [l.id, l.label]));
  list.innerHTML = profiles.map((p) => {
    const xp = (() => { try { return normalizeProgress(JSON.parse(localStorage.getItem(progressKey(p.id)) || '{}')).xp; } catch { return 0; } })();
    const lv = levelOf(xp);
    return `<div class="profile-row ${p.id === activeId() ? 'active' : ''}">
      <span>${esc(p.icon)}</span>
      <span class="profile-row-name">${esc(p.name)}</span>
      <span class="profile-row-meta">${esc(levelLabels[p.level] || p.level)} · Niv. ${lv} · ${xp} XP</span>
      ${p.id === activeId() ? '<span class="badge badge-track">Actif</span>' : `<button type="button" class="btn btn-secondary btn-sm" data-profile-action="activate" data-id="${esc(p.id)}">Choisir</button>`}
      <button type="button" class="btn btn-ghost btn-sm" data-profile-action="edit" data-id="${esc(p.id)}">Modifier</button>
      ${profiles.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm danger" data-profile-action="delete" data-id="${esc(p.id)}">Supprimer</button>` : ''}
    </div>`;
  }).join('');
}

function switchProfile(id) {
  try {
    selectProfile(id, undefined, levelRegistry);
    me = activeProfile(loadProfiles(undefined, levelRegistry));
    profiles = loadProfiles(undefined, levelRegistry);
    state = load();
    progress = loadProgress();
    qcmConfig = (() => { try { return normalizeQcmConfig(JSON.parse(localStorage.getItem(qcmKey(activeId())) || '{}')); } catch { return normalizeQcmConfig({}); } })();
    quizTrack = (() => { try { return localStorage.getItem(`revisstl.track.v1.${activeId()}`) || 'all'; } catch { return 'all'; } })();
    quizLimit = (() => { try { return Number(localStorage.getItem(`revisstl.limit.v1.${activeId()}`)) || 10; } catch { return 10; } })();
    session = null; court = null; stopCourtTimer();
    ficheTrack = 'all'; cardTrack = 'all'; ficheQuery = ''; ficheLimit = 24;
    cardIndex = 0; cardQueue = [];
    composeCatalog();
    if (state.prefs.chapterId !== 'all' && !ALL_CHAPTERS.some((c) => c.id === state.prefs.chapterId)) {
      state.prefs.chapterId = 'all';
    }
    syncLevelFilters();
    view = 'dashboard';
    renderProfileBar(); render();
  } catch (err) { toast(err.message); }
}

let editingProfileId = null;
function openProfileDialog() {
  editingProfileId = null;
  $('#profile-form-title').textContent = 'Ajouter un élève';
  $('#profile-form').reset();
  $('#profile-qcm').value = '3';
  renderProfileDialog();
  $('#profile-dialog').showModal();
}
function setView(next) {
  if (view === 'court' && next !== 'court') stopCourtTimer();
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
  renderProfileBar();
  if (view === 'dashboard') { renderGrowthPanel(); renderDashboard(); }
  else if (view === 'quiz') renderQuiz();
  else if (view === 'court') renderCourt();
  else if (view === 'mistakes') renderMistakes();
  else if (view === 'fiches') renderFiches();
  else if (view === 'cards') renderCards();
  else if (view === 'ai') renderAI();
  else if (view === 'kb') renderKB();
}

function renderDashboard() {
  const levelLabel = loadLevels(undefined, levelRegistry).find((l) => l.id === me?.level)?.label || me?.level || '';
  const eyebrow = $('#dash-eyebrow');
  if (eyebrow) eyebrow.textContent = `RévisFamille · ${levelLabel}${me?.level === 'terminale-stl' ? ' · Spécialité Biochimie-biologie-biotechnologies' : ''}`;
  const dashTitle = $('#dash-title');
  if (dashTitle) dashTitle.textContent = (!me?.level || me.level === 'terminale-stl')
    ? 'Votre laboratoire de révision, prêt à l’emploi.'
    : `Votre espace ${levelLabel}, prêt à l’emploi.`;
  const heroText = $('#dash-hero-text');
  if (heroText) heroText.textContent = me?.level === 'terminale-stl'
    ? 'Programme officiel éduscol, cours de Vive les SVT, QCM corrigés, cartes mémoire et carnet d’erreurs : chaque réponse révèle vos lacunes et lance la séance ciblée.'
    : `Programme officiel ${levelLabel} : ${ALL_CHAPTERS.length} chapitres, ${ALL_QUESTIONS.length} QCM corrigés, fiches et cartes mémoire répartis sur ${new Set(ALL_CHAPTERS.map((c) => c.subject)).size} disciplines. Chaque réponse nourrit votre carnet d’erreurs et votre XP.`;
  const totalAnswers = state.answers.length;
  const correct = state.answers.filter((a) => a.correct).length;
  const globalRate = totalAnswers ? correct / totalAnswers : 0;
  const open = openMistakes(state).length;
  const reviewFiches = Object.keys(state.ficheReview).length;
  const showRate = totalAnswers >= 5;
  const firstOpen = openMistakes(state).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  const firstOpenQuestion = firstOpen ? questionById(firstOpen.questionId) : null;
  const masteryText = (s) => {
    if (!s.attempts) return 'Non testé';
    if (s.open) return `À renforcer · ${s.correct}/${s.attempts} juste${s.attempts > 1 ? 's' : ''}`;
    if (showRate && s.attempts >= 3) return `Maîtrise ${pct(s.rate)} · ${s.correct}/${s.attempts}`;
    return `${s.correct}/${s.attempts} juste${s.attempts > 1 ? 's' : ''}`;
  };
  const isStl = !me?.level || me.level === 'terminale-stl';
  const core = ALL_CHAPTERS.filter((c) => ['stl-S', 'stl-T', 'stl-L', 'stl-P1'].includes(c.track));
  const strip = isStl ? `<div class="mastery-strip" aria-label="Carte des modules STL">${core.map((c) => {
    const st = chapterStats(state, c.id, ALL_QUESTIONS);
    const tone = c.track === 'stl-S' ? 'svt' : c.track === 'stl-T' ? 'chimie' : c.track === 'stl-L' ? 'lab' : 'p1';
    return `<span class="mastery-seg ${tone}" title="${esc(c.title)} : ${st.attempts ? pct(st.rate) : 'non testé'}" style="opacity:${st.attempts ? 0.35 + st.rate * 0.65 : 0.2}"></span>`;
  }).join('')}</div><div class="mastery-legend"><span>Parcours :</span><span><i class="dot svt"></i>Concepts S</span><span><i class="dot chimie"></i>Techno T</span><span><i class="dot lab"></i>Labo L</span><span><i class="dot p1"></i>1re STL</span></div>` : '';
  $('#hero-panel').innerHTML = (totalAnswers === 0
    ? `<h3>Prêt pour la première séance ?</h3>
       <p class="muted">${ALL_QUESTIONS.length} QCM corrigés, ${ALL_FICHES.length} fiches de cours et ${ALL_CARDS.length} cartes mémoire issus du programme officiel.</p>
       <div class="hero-ring"><strong>0</strong><span>réponse enregistrée</span></div>${strip}`
    : totalAnswers < 5
      ? (firstOpenQuestion
        ? `<h3>Une erreur à corriger maintenant</h3>
           <p class="muted">${esc(chapterById(firstOpenQuestion.chapterId)?.title || firstOpenQuestion.chapterId)} — ${esc(firstOpenQuestion.prompt)}</p>
           <div class="hero-actions"><button type="button" class="btn btn-primary btn-sm" data-action="start-mistakes">Retenter cette erreur</button><button type="button" class="btn btn-ghost btn-sm" data-action="go-fiches" data-chapter="${esc(firstOpenQuestion.chapterId)}">Voir la fiche</button></div>
           ${strip}`
        : `<h3>Première réponse enregistrée</h3>
           <p class="muted">Continuez quelques questions : votre taux de maîtrise apparaîtra après 5 réponses.</p>
           <div class="hero-ring"><strong>${totalAnswers}</strong><span>réponse${totalAnswers > 1 ? 's' : ''} enregistrée${totalAnswers > 1 ? 's' : ''}</span></div>
           ${strip}`)
      : `<h3>Votre maîtrise globale</h3>
         <div class="hero-ring"><strong>${pct(globalRate)}</strong><span>sur ${totalAnswers} réponses</span></div>
         <div class="bar ${barClass(globalRate, totalAnswers)}"><span style="width:${Math.round(globalRate * 100)}%"></span></div>
         ${strip}
         <p class="muted">${open > 0 ? `${open} erreur${open > 1 ? 's' : ''} à revoir · séance ciblée prête.` : 'Aucune erreur ouverte : entretenez vos acquis avec les cartes mémoire.'}</p>`);

  const weakBtn = $('.hero-actions [data-action="start-weak"]');
  if (weakBtn) weakBtn.textContent = open ? `Réviser mes faiblesses · ${open} erreur${open > 1 ? 's' : ''}` : 'Réviser mes faiblesses';

  $('#stats-grid').innerHTML = [
    ['Réponses données', String(totalAnswers), ''],
    ['Taux de réussite', showRate ? pct(globalRate) : '—', showRate && globalRate >= 0.7 ? 'good' : '', showRate ? '' : 'Après 5 réponses'],
    ['Erreurs à revoir', String(open), open ? 'bad' : 'good', ''],
    ['Fiches à revoir', String(reviewFiches), '', ''],
  ].map(([label, value, cls, hint]) => `<div class="stat-tile"><div class="stat-label">${label}</div><div class="stat-value ${cls}">${value}</div>${hint ? `<div class="stat-hint">${hint}</div>` : ''}</div>`).join('');

  const ranked = weakChapters(state, ALL_CHAPTERS, ALL_QUESTIONS);
  const tested = ranked.filter((x) => x.stats.attempts > 0);
  const toShow = (tested.length >= 3 ? tested : ranked.filter((x) => isStl ? trackOf(x.chapter).startsWith('stl-') : true)).slice(0, 4);
  $('#weak-list').innerHTML = toShow.map(({ chapter, stats }) => `
    <div class="chapter-row${stats.open ? ' has-open' : ''}">
      <div>
        <strong>${esc(chapter.title)}</strong>
        <div class="chapter-meta">${chapterBadge(chapter.id)} <span class="badge badge-track">${esc(trackLabel(trackOf(chapter)))}</span></div>
        <div class="chapter-status"><span>${masteryText(stats)}</span>${stats.open ? `<span class="badge badge-open">${stats.open} erreur${stats.open > 1 ? 's' : ''} ouverte${stats.open > 1 ? 's' : ''}</span>` : ''}</div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="start-chapter" data-chapter="${esc(chapter.id)}">QCM →</button>
      <div class="bar ${stats.open ? 'low' : stats.rate < 0.7 && stats.attempts ? 'mid' : ''}" aria-hidden="true"><span style="width:${stats.attempts ? Math.max(6, Math.round(stats.rate * 100)) : 0}%"></span></div>
    </div>`).join('');

  const titleEl = $('#all-section-title');
  const subEl = $('#all-section-sub');
  if (titleEl) titleEl.textContent = isStl ? 'Parcours STL Biochimie' : `Programme ${levelLabel} · toutes disciplines`;
  if (subEl) subEl.textContent = isStl
    ? 'Modules S (concepts), T (technologies), L (laboratoire) et prérequis de Première STL.'
    : `${ALL_CHAPTERS.length} chapitres officiels répartis sur ${new Set(ALL_CHAPTERS.map((c) => c.subject)).size} disciplines : choisissez un chapitre pour lancer son QCM.`;
  const shownChapters = isStl ? core.slice(0, 18) : (() => {
    const bySub = new Map();
    for (const c of ALL_CHAPTERS) {
      if (!bySub.has(c.subject)) bySub.set(c.subject, []);
      bySub.get(c.subject).push(c);
    }
    const out = [];
    for (let i = 0; i < 3; i++) for (const list of bySub.values()) if (list[i]) out.push(list[i]);
    return out;
  })();
  $('#all-chapters').innerHTML = shownChapters.map((c) => {
    const s = chapterStats(state, c.id, ALL_QUESTIONS);
    return `<div class="chapter-card">
      <div class="chapter-meta">${chapterBadge(c.id)} <span class="badge badge-track">${esc(trackLabel(c.track))}</span></div>
      <h3>${esc(c.title)}</h3>
      <p class="muted">${esc(c.subtitle || '')}</p>
      <div class="chapter-card-foot"><span>${s.attempts ? (showRate && s.attempts >= 3 ? pct(s.rate) : `${s.correct}/${s.attempts}`) : 'Non testé'}</span><button type="button" class="btn btn-ghost btn-sm" data-action="start-chapter" data-chapter="${esc(c.id)}">QCM →</button></div>
    </div>`;
  }).join('');
}

function videoHelp(chapterId, q) {
  const idx = VIDEO_INDEX?.chapters || {};
  let list = idx[chapterId] || idx[q?.chapterId] || [];
  if (!list.length) {
    const mod = moduleOf(chapterId);
    if (mod !== chapterId) list = idx[mod] || [];
  }
  const ch = chapterById(chapterId);
  const title = String(ch?.title || '').replace(/^[STLTP]\d+(?:\.\d+)?\s*[·.—–-]?\s*/, '');
  const terms = (q?.prompt || '').toLowerCase().match(/[a-zà-ÿ]{5,}/g) || [];
  const stop = /^(quell|quelle|quels|quelles|comment|pourquoi|dans|avec|entre|sont|être|une|des|les|est|sur|par|pas|plus|tout|tous|même|celle|ceux|ainsi|donc|alors|quand|après|avant|sous|chez|leur|leurs|donné|donnée|module|programme|terminale|notion|appartient|affirmation|correspond|définition|bonne|réponse|exacte|relève|quelques)/;
  const kw = [...new Set(terms.filter((w) => !stop.test(w)))].slice(0, 3).join(' ');
  const level = levelOfChapter(chapterById(chapterId) || { id: chapterId });
  const levelQuery = level === '6e' ? 'cours 6e collège' : level === '2nde' ? 'cours seconde lycée' : 'cours Terminale STL';
  const query = [title, kw, levelQuery].filter(Boolean).join(' ');
  const base = VIDEO_INDEX?.searchUrl || 'https://www.youtube.com/results?search_query=';
  const searchUrl = base + encodeURIComponent(query);
  const links = list.slice(0, 2).map((v) => `<a class="video-link" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener noreferrer"><strong>${esc(v.title)}</strong><span>${esc(v.channel || 'YouTube')}${v.duration ? ' · ' + esc(v.duration) : ''}</span></a>`).join('');
  return `<div class="video-help">
    <h4>▶ Vidéos pour comprendre</h4>
    ${links || '<p class="muted">Pas encore de vidéo indexée pour ce chapitre : utilisez la recherche ciblée.</p>'}
    <a class="video-search" href="${esc(searchUrl)}" target="_blank" rel="noopener noreferrer">🔎 Recherche YouTube ciblée : ${esc(query)}</a>
  </div>`;
}

function renderQuiz() {
  const autoInLevel = ALL_QUESTIONS.filter((q) => AUTO_QCM.some((a) => a.id === q.id)).length;
  const levelLabel = loadLevels(undefined, levelRegistry).find((l) => l.id === me?.level)?.label || me?.level || 'Terminale STL';
  $('#quiz-subtitle').textContent = autoInLevel === ALL_QUESTIONS.length
    ? `${ALL_QUESTIONS.length} questions corrigées générées depuis le programme officiel ${levelLabel} (${qcmConfig.perChapter} / chapitre, réglable dans « Ma base »).`
    : `${ALL_QUESTIONS.length} questions corrigées : ${ALL_QUESTIONS.length - autoInLevel} QCM ciblés et ${autoInLevel} QCM générés depuis la base (${qcmConfig.perChapter} / chapitre, réglable dans « Ma base »).`;
  if (session) { renderQuizRun(); return; }
  $('#quiz-run').hidden = true;
  $('#quiz-setup').hidden = false;
  const tracks = tracksForLevel(me?.level, ALL_CHAPTERS).map((t) => `<button type="button" class="chip ${quizTrack === t.id ? 'chip-active' : ''}" data-quiz-track="${t.id}">${esc(t.label)}</button>`).join('');
  const chaptersOfTrack = ALL_CHAPTERS.filter((c) => quizTrack !== 'all' ? trackOf(c) === quizTrack : true);
  const countFor = (c) => questionsForChapter(c.id, ALL_QUESTIONS).length;
  const withQuestions = chaptersOfTrack.filter((c) => countFor(c) > 0);
  const options = withQuestions.slice()
    .sort((a, b) => countFor(b) - countFor(a) || a.title.localeCompare(b.title, 'fr'))
    .map((c) => `<option value="${esc(c.id)}" ${state.prefs.chapterId === c.id ? 'selected' : ''}>${esc(c.title)} (${countFor(c)})</option>`).join('');
  const inTrack = ALL_QUESTIONS.filter((q) => {
    const c = chapterById(q.chapterId);
    return c && (quizTrack !== 'all' ? trackOf(c) === quizTrack : true);
  });
  const count = state.prefs.chapterId === 'all'
    ? inTrack.length
    : questionsForChapter(state.prefs.chapterId, inTrack).length;
  const emptyNote = chaptersOfTrack.length - withQuestions.length;
  $('#quiz-setup').innerHTML = `
    <h2>Préparer une séance</h2>
    <div class="filter-row" role="group" aria-label="Choisir un parcours">${tracks}</div>
    <div class="setup-grid">
      <label class="field">Chapitre <select id="quiz-chapter"><option value="all">Tous les chapitres du parcours</option>${options}</select></label>
      <label class="field">Nombre de questions <select id="quiz-limit">${[5, 10, 15, 20, 30, 50].map((n) => `<option value="${n}" ${n === quizLimit ? 'selected' : ''}>${n} questions</option>`).join('')}</select></label>
    </div>
    <div class="setup-actions">
      <button type="button" class="btn btn-primary" data-action="start-filtered">Commencer le QCM</button>
      <button type="button" class="btn btn-secondary" data-action="start-weak">Réviser mes faiblesses</button>
      <button type="button" class="btn btn-secondary" data-action="start-mistakes" ${openMistakes(state).length ? '' : 'disabled'}>Refaire mes erreurs (${openMistakes(state).length})</button>
      <button type="button" class="btn btn-ghost" data-action="go-qcm-config">⚙️ Régler la génération auto</button>
    </div>
    <p class="muted" id="quiz-pool-note">${count} question${count > 1 ? 's' : ''} disponible${count > 1 ? 's' : ''} dans ce parcours.${emptyNote ? ` ${emptyNote} chapitre${emptyNote > 1 ? 's' : ''} sans QCM : consultez « Fiches & sources ».` : ''}</p>`;
}

function renderQuizRun() {
  $('#quiz-setup').hidden = true;
  $('#quiz-run').hidden = false;
  if (session.done) { renderQuizSummary(); return; }
  const q = session.list[session.index];
  const chosen = session.choiceIndex;
  const correct = chosen === q.answer;
  const ch = chapterById(q.chapterId);
  const progressBar = `<div class="quiz-progress"><span>Question ${session.index + 1} / ${session.list.length}</span><div class="bar"><span style="width:${Math.round((session.index + 1) / session.list.length * 100)}%"></span></div></div>`;
  const opts = q.options.map((opt, i) => {
    let cls = 'option';
    let mark = '';
    if (session.answered) {
      if (i === q.answer) { cls += ' correct'; mark = '<span class="option-mark">✓ Bonne réponse</span>'; }
      else if (i === chosen) { cls += ' wrong'; mark = '<span class="option-mark">✗ Votre réponse</span>'; }
    }
    return `<button type="button" class="${cls}" data-action="choose" data-index="${i}" ${session.answered ? 'disabled' : ''}>
      <span class="option-key" aria-hidden="true">${i + 1}</span><span class="option-text">${esc(opt)}${mark}</span>
    </button>`;
  }).join('');
  const recorded = state.answers.slice(session.startAnswers || 0);
  const scoreNow = recorded.filter((a) => a.correct).length;
  $('#quiz-run').innerHTML = `<div class="quiz-card">
    <div class="quiz-toolbar">
      <span class="badge badge-track">${esc(trackLabel(trackOf(ch || { id: q.chapterId })))} · ${scoreNow}/${recorded.length} justes</span>
      <button type="button" class="btn btn-ghost btn-sm" data-action="quit-session">Quitter / changer de filtre</button>
    </div>
    ${progressBar}
    <div class="chapter-meta">${chapterBadge(q.chapterId)} <span class="badge badge-track">${esc(trackLabel(trackOf(ch || { id: q.chapterId })))}</span> ${esc(ch?.title || q.chapterId)} ${diffBadge(q.difficulty)}</div>
    <h2>${esc(q.prompt)}</h2>
    <div class="options">${opts}</div>
    ${session.answered ? `<div class="feedback ${correct ? '' : 'wrong'}" role="status">
      <strong>${correct ? 'Bonne réponse.' : `Réponse incorrecte — la bonne réponse est « ${esc(q.options[q.answer])} ».`}</strong>
      <p>${esc(q.explanation)}</p>
      ${!correct ? `<p class="mistake-notice">Enregistrée dans <button type="button" class="link-btn link-btn-inline" data-action="go-mistakes">Mes erreurs</button> · ${openMistakes(state).length} erreur${openMistakes(state).length > 1 ? 's' : ''} à revoir</p>${videoHelp(q.chapterId, q)}` : ''}
      <div class="feedback-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="next-question">${session.index + 1 === session.list.length ? 'Voir le bilan' : 'Question suivante'}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="go-fiches" data-chapter="${esc(q.chapterId)}">Voir les fiches du module</button>
        ${!correct ? `<button type="button" class="btn btn-ghost btn-sm" data-action="ai-explain-mistake" data-id="${esc(q.id)}">🤖 Expliquer avec l’IA</button>` : ''}
      </div>
    </div>` : ''}
  </div>`;
}

function renderQuizSummary() {
  const rows = state.answers.slice(session.startAnswers || 0);
  const total = rows.length;
  const ok = rows.filter((a) => a.correct).length;
  const missed = rows.filter((a) => !a.correct).map((a) => questionById(a.questionId)).filter(Boolean);
  const missedIds = [...new Set(missed.map((q) => q.chapterId))];
  $('#quiz-run').innerHTML = `<div class="quiz-card quiz-summary">
    <div class="chapter-meta"><span class="badge badge-track">Bilan de séance</span></div>
    <h2>Séance terminée</h2>
    <div class="quiz-summary-score">${ok} / ${total} bonnes réponses (${total ? pct(ok / total) : '—'})</div>
    <p class="muted">${missed.length ? `${missed.length} erreur${missed.length > 1 ? 's' : ''} enregistrée${missed.length > 1 ? 's' : ''} dans votre carnet, ${missedIds.length} module${missedIds.length > 1 ? 's' : ''} à renforcer.` : 'Aucune erreur : excellent travail.'}</p>
    ${missed.length ? `<ul>${missed.slice(0, 6).map((q) => `<li>${esc(chapterById(q.chapterId)?.title || q.chapterId)} — ${esc(q.prompt)}</li>`).join('')}</ul>` : ''}
    <div class="setup-actions">
      <button type="button" class="btn btn-primary" data-action="start-mistakes">Refaire mes erreurs (${openMistakes(state).length})</button>
      <button type="button" class="btn btn-secondary" data-action="start-filtered">Nouvelle séance</button>
      <button type="button" class="btn btn-secondary" data-action="quit-session">Choisir un autre module</button>
    </div>
  </div>`;
}

function renderMistakes() {
  const all = Object.values(state.mistakes).map((m) => ({ ...m, question: questionById(m.questionId) })).filter((m) => m.question);
  const rows = all.filter((m) => mistakeFilter === 'all' || m.status === mistakeFilter)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  $('#mistake-actions').innerHTML = openMistakes(state).length
    ? `<button type="button" class="btn btn-primary btn-sm" data-action="start-mistakes">Refaire mes erreurs (${openMistakes(state).length})</button>` : '';
  $('#mistake-list').innerHTML = rows.length ? rows.map((m) => {
    const q = m.question;
    const chapter = chapterById(q.chapterId);
    return `<article class="mistake-card">
      <div class="chapter-meta">${chapterBadge(q.chapterId)} <span class="badge badge-track">${esc(trackLabel(trackOf(chapter || { id: q.chapterId })))}</span> ${esc(chapter?.title || q.chapterId)} ${m.status === 'open' ? '<span class="badge badge-open">À revoir</span>' : '<span class="badge badge-good">Maîtrisée</span>'}</div>
      <h3>${esc(q.prompt)}</h3>
      <p class="muted">Votre réponse : <strong>${esc(q.options[m.chosenIndex] ?? '—')}</strong></p>
      <p>Bonne réponse : <strong>${esc(q.options[q.answer])}</strong></p>
      <p class="muted">${esc(q.explanation)}</p>
      <div class="row-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="ai-explain-mistake" data-id="${esc(m.questionId)}">🤖 Expliquer avec l’IA</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-mastered" data-id="${esc(m.questionId)}">${m.status === 'open' ? 'Marquer maîtrisée' : 'Rouvrir'}</button>
        <button type="button" class="btn btn-ghost btn-sm danger" data-action="remove-mistake" data-id="${esc(m.questionId)}">Retirer</button>
      </div>
    </article>`;
  }).join('') : `<p class="empty">Aucune erreur dans ce filtre. ${all.length ? '' : 'Lancez un QCM pour remplir votre carnet.'}</p>`;
}

function renderFiches() {
  const q = ficheQuery.trim().toLowerCase();
  const rows = ALL_FICHES.filter((f) => {
    const ch = chapterById(f.chapterId);
    const tr = trackOf(ch || { id: f.chapterId });
    if (ficheTrack !== 'all' && tr !== ficheTrack) return false;
    if (ficheReviewOnly && !state.ficheReview[f.id]) return false;
    if (!q) return true;
    return `${f.title} ${f.summary} ${(f.points || []).join(' ')} ${ch?.title || ''}`.toLowerCase().includes(q);
  });
  $('#fiche-count').textContent = `${rows.length} fiche${rows.length > 1 ? 's' : ''} sur ${ALL_FICHES.length} dans la base`;
  const shown = rows.slice(0, ficheLimit);
  $('#fiche-list').innerHTML = shown.map((f) => {
    const ch = chapterById(f.chapterId);
    const flagged = !!state.ficheReview[f.id];
    const src = f.source || ch?.source || '';
    return `<article class="fiche-card">
      <div class="chapter-meta">${chapterBadge(f.chapterId)} <span class="badge badge-track">${esc(trackLabel(trackOf(ch || { id: f.chapterId })))}</span>${flagged ? '<span class="badge badge-open">À revoir</span>' : ''}</div>
      <h3>${esc(f.title)}</h3>
      <p class="muted">${esc(ch?.title || '')}</p>
      <ul>${(f.points || []).slice(0, 4).map((p) => `<li>${esc(p)}</li>`).join('')}${(f.points || []).length > 4 ? `<li class="muted">… et ${(f.points || []).length - 4} point(s)</li>` : ''}</ul>
      <div class="fiche-foot">
        <button type="button" class="btn btn-ghost btn-sm ${flagged ? 'flagged' : ''}" data-action="toggle-fiche" data-id="${esc(f.id)}">${flagged ? '✓ À revoir' : 'Marquer à revoir'}</button>
        ${src ? `<a class="btn btn-ghost btn-sm" href="${esc(src)}" target="_blank" rel="noopener">Source ↗</a>` : ''}
      </div>
    </article>`;
  }).join('') + (rows.length > ficheLimit ? `<button type="button" class="btn btn-secondary" data-action="more-fiches">Afficher 48 fiches de plus (${rows.length - ficheLimit} restantes)</button>` : '')
    + (!rows.length ? '<p class="empty">Aucune fiche ne correspond à cette recherche.</p>' : '');
}

function cardPool() {
  return ALL_CARDS.filter((c) => cardTrack === 'all' || trackOf(chapterById(c.chapterId) || { id: c.chapterId }) === cardTrack);
}
function renderCards() {
  const pool = cardPool();
  if (!pool.length) { cardQueue = []; $('#card-stage').innerHTML = '<p class="empty">Aucune carte dans ce parcours.</p>'; return; }
  if (cardIndex >= pool.length) cardIndex = 0;
  if (!cardQueue.length || cardQueue[cardIndex]?.id !== pool[cardIndex].id || cardQueue.length !== pool.length) {
    cardQueue = pool;
    cardFlipped = false;
  }
  const c = cardQueue[cardIndex];
  const ch = chapterById(c.chapterId);
  const progress = cardProgress();
  const known = !!progress[c.id];
  $('#card-stage').innerHTML = `
    <div class="chapter-meta">${chapterBadge(c.chapterId)} <span class="badge badge-track">${esc(trackLabel(trackOf(ch || { id: c.chapterId })))}</span> <span>Carte ${cardIndex + 1} / ${cardQueue.length}</span> ${known ? '<span class="badge badge-good">Je sais</span>' : ''}</div>
    <p class="muted">${esc(ch?.title || '')}</p>
    <h2 class="card-question">${esc(c.question)}</h2>
    ${cardFlipped ? `<div class="card-answer"><strong>Réponse</strong><p>${esc(c.answer)}</p>${c.source ? `<a href="${esc(c.source)}" target="_blank" rel="noopener">Voir la source ↗</a>` : ''}</div>` : '<p class="card-hint">Retournez la carte pour vérifier votre réponse.</p>'}
    <div class="setup-actions">
      ${cardFlipped
        ? `<button type="button" class="btn btn-primary" data-action="card-know">Je sais ✓</button>
           <button type="button" class="btn btn-secondary" data-action="card-review">À revoir</button>`
        : `<button type="button" class="btn btn-primary" data-action="card-flip">Afficher la réponse</button>`}
      <button type="button" class="btn btn-ghost" data-action="card-prev" ${cardIndex === 0 ? 'disabled' : ''}>← Précédente</button>
      <button type="button" class="btn btn-ghost" data-action="card-next">Suivante →</button>
    </div>`;
}

function renderQcmConfig() {
  const el = $('#qcm-config-panel');
  if (!el) return;
  const cfg = qcmConfig;
  const total = AUTO_QCM.length;
  const chapters = (KB.chapters || []).length;
  el.innerHTML = `
    <div class="section-head">
      <div>
        <h2>⚙️ Génération automatique des QCM</h2>
        <p class="muted">Les questions sont créées depuis ${chapters} chapitres et ${(KB.fiches || []).length} fiches de la base. Réglez le volume puis régénérez instantanément.</p>
      </div>
      <span class="badge badge-track" id="qcm-config-count">${total} QCM auto · ${ALL_QUESTIONS.length} au total</span>
    </div>
    <div class="setup-grid qcm-config-grid">
      <label class="field">Questions par chapitre (1–12)
        <div class="range-row">
          <input id="qcm-per-chapter" type="range" min="1" max="12" step="1" value="${cfg.perChapter}">
          <output id="qcm-per-chapter-val" for="qcm-per-chapter">${cfg.perChapter}</output>
        </div>
      </label>
      <label class="field">Plafond total (20–2000)
        <input id="qcm-max-total" type="number" min="20" max="2000" step="20" value="${cfg.maxTotal}">
      </label>
    </div>
    <div class="filter-row" role="group" aria-label="Réglages rapides">
      ${[1, 2, 3, 5, 8, 12].map((n) => `<button type="button" class="chip ${cfg.perChapter === n ? 'chip-active' : ''}" data-qcm-preset="${n}">${n} / chapitre</button>`).join('')}
    </div>
    <div class="qcm-config-checks">
      <label class="check-field"><input id="qcm-include-web" type="checkbox" ${cfg.includeWeb ? 'checked' : ''}> Vive les SVT &amp; PDF</label>
      <label class="check-field"><input id="qcm-include-personal" type="checkbox" ${cfg.includePersonal ? 'checked' : ''}> Mes notes personnelles</label>
      <label class="check-field"><input id="qcm-official-only" type="checkbox" ${cfg.officialOnly ? 'checked' : ''}> Modules officiels STL uniquement</label>
    </div>
    <div class="setup-actions">
      <button type="button" class="btn btn-primary" data-action="qcm-config-apply">Appliquer et régénérer</button>
      <button type="button" class="btn btn-secondary" data-action="sync">⚡ Actualiser la base puis régénérer</button>
    </div>`;
}

function readQcmConfigForm() {
  const cfg = {
    perChapter: Number($('#qcm-per-chapter')?.value || qcmConfig.perChapter),
    maxTotal: Number($('#qcm-max-total')?.value || qcmConfig.maxTotal),
    includeWeb: $('#qcm-include-web')?.checked !== false,
    includePersonal: $('#qcm-include-personal')?.checked !== false,
    officialOnly: !!$('#qcm-official-only')?.checked,
  };
  return normalizeQcmConfig(cfg);
}

async function applyQcmConfig(cfg, { notify = true } = {}) {
  qcmConfig = normalizeQcmConfig(cfg);
  AUTO_QCM = generateAutoQuestions(KB, qcmConfig);
  try { localStorage.setItem('revisstl.qcm-config.v1', JSON.stringify(qcmConfig)); } catch {}
  composeCatalog();
  render();
  if (online) {
    try {
      const res = await fetch('/api/qcm-config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(qcmConfig),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
    } catch {}
  }
  const localStore = window.__REVISSTL_SAVE_BUNDLE__;
  if (typeof localStore === 'function') localStore('qcmConfig', qcmConfig);
  if (notify) toast(`${AUTO_QCM.length} QCM générés depuis la base (${qcmConfig.perChapter} / chapitre).`);
}

function renderKB() {
  renderQcmConfig();
  const stats = KB.stats || {};
  $('#kb-stats').innerHTML = [
    ['Sources indexées', String((KB.sources || []).length), ''],
    ['Modules / chapitres', String(ALL_CHAPTERS.length), ''],
    ['Fiches de cours', String(ALL_FICHES.length), ''],
    ['Cartes mémoire', String(ALL_CARDS.length), ''],
    ['Documents hors ligne', String(stats.downloadedFiles || 0), ''],
    ['Dernière maj', (KB.generatedAt || '').replace('T', ' ').slice(0, 16), ''],
  ].map(([label, value, cls]) => `<div class="stat-tile"><div class="stat-label">${label}</div><div class="stat-value ${cls}">${value}</div></div>`).join('');

  const sources = KB.sources || [];
  $('#source-list').innerHTML = sources.slice(0, sourceLimit).map((s) => `<div class="source-row">
    <div><strong>${esc(s.title)}</strong><div class="muted">${esc(s.group)} · ${esc(s.type.toUpperCase())}</div></div>
    <div class="row-actions">
      ${s.local ? `<a class="btn btn-ghost btn-sm" href="/${esc(s.local)}" target="_blank" rel="noopener">Local ↗</a>` : ''}
      <a class="btn btn-ghost btn-sm" href="${esc(s.url)}" target="_blank" rel="noopener">Origine ↗</a>
    </div>
  </div>`).join('') + (sources.length > sourceLimit
    ? `<button type="button" class="btn btn-secondary btn-sm" data-action="more-sources">Afficher 8 documents de plus (${sources.length - sourceLimit} restants)</button>`
    : '') + `<p class="muted">${sources.length} source(s) au total.</p>`;

  if (!online) {
    $('#personal-list').innerHTML = '<p class="muted">Mode hors ligne : lancez <code>一键启动.bat</code> pour pouvoir ajouter vos propres fiches et activer la mise à jour en 1 clic.</p>';
    return;
  }
  fetch('/api/personal').then((r) => r.json()).then((db) => {
    $('#personal-list').innerHTML = (db.notes || []).length
      ? `<h3>Mes notes (${db.notes.length})</h3>` + db.notes.map((n) => `<div class="source-row">
          <div><strong>${esc(n.title)}</strong><div class="muted">${esc(n.subject)} · ${esc(n.content.slice(0, 90))}…</div></div>
          <button type="button" class="btn btn-ghost btn-sm danger" data-action="delete-personal" data-id="${esc(n.id)}">Supprimer</button>
        </div>`).join('')
      : '<p class="muted">Aucune note personnelle pour le moment.</p>';
  }).catch(() => {});
}

function startSession(list) {
  if (!list.length) { toast('Aucune question dans ce parcours.'); return; }
  session = { list, index: 0, choiceIndex: null, answered: false, done: false, startAnswers: state.answers.length };
  setView('quiz');
}
function startFiltered(track = null, chapterId = null) {
  const t = track ?? quizTrack ?? 'all';
  const c = chapterId ?? state.prefs.chapterId ?? 'all';
  const limit = Number($('#quiz-limit')?.value || quizLimit || 10);
  let pool = ALL_QUESTIONS.filter((q) => {
    const ch = chapterById(q.chapterId);
    if (!ch) return false;
    if (t !== 'all' && trackOf(ch) !== t) return false;
    return true;
  });
  if (c !== 'all') pool = questionsForChapter(c, pool);
  // Mélange déterministe par session pour varier les questions
  const shuffled = pool.slice().sort(() => Math.random() - 0.5);
  startSession(shuffled.slice(0, limit));
}

function stopCourtTimer() {
  clearInterval(courtTimer);
  courtTimer = null;
}
function startCourtTimer() {
  stopCourtTimer();
  const secs = PACES[court?.pace]?.seconds || 0;
  if (!secs) return;
  court.left = secs;
  courtTimer = setInterval(() => {
    if (!court || court.ruling || view !== 'court') { stopCourtTimer(); return; }
    court.left -= 1;
    const el = $('#court-clock');
    if (el) el.textContent = `${Math.max(0, court.left)} s`;
    if (court.left <= 0) {
      stopCourtTimer();
      decideCourt({ type: 'timeout' });
    }
  }, 1000);
}

function renderCourtSetup() {
  $('#court-run').hidden = true;
  $('#court-setup').hidden = false;
  const tracks = tracksForLevel(me?.level, ALL_CHAPTERS).map((t) => `<button type="button" class="chip ${courtTrack === t.id ? 'chip-active' : ''}" data-court-track="${t.id}">${esc(t.label)}</button>`).join('');
  $('#court-setup').innerHTML = `
    <h2>Ouvrir une audience</h2>
    <p class="muted">À chaque dossier, l’accusation avance une affirmation. Vérifiez-la contre la pièce à conviction (extrait sourcé du programme), puis confirmez ou formulez une objection avec le motif exact.</p>
    <div class="filter-row" role="group" aria-label="Choisir un parcours du procès">${tracks}</div>
    <div class="setup-grid">
      <label class="field">Cadence <select id="court-pace">${Object.entries(PACES).map(([k, v]) => `<option value="${k}" ${courtPace === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
      <label class="field">Nombre de dossiers <select id="court-limit">${[5, 8, 12].map((n) => `<option value="${n}" ${courtLimit === n ? 'selected' : ''}>${n} dossiers</option>`).join('')}</select></label>
      <label class="field">Tirage (seed) <input id="court-seed" type="number" min="1" max="999999" value="${courtSeed}"></label>
    </div>
    <div class="setup-actions">
      <button type="button" class="btn btn-primary" data-action="court-start">Ouvrir l’audience →</button>
    </div>
    <p class="muted">Objection juste : +${COURT.gain} jury · erreur ou fausse objection : −${COURT.loss} jury et 1 avertissement. Objectif : ${COURT.target} points de jury avant ${COURT.warnings} avertissements. Chaque décision alimente vos « Mes erreurs ».</p>`;
}

function startCourt(seed = courtSeed) {
  stopCourtTimer();
  courtSeed = Number(seed) || 2026;
  court = {
    seed: courtSeed,
    track: courtTrack,
    pace: courtPace,
    cases: buildCases(ALL_QUESTIONS, ALL_CHAPTERS, ALL_FICHES, { seed: courtSeed, track: courtTrack, limit: courtLimit }),
    index: 0,
    decisions: [],
    ruling: false,
    left: PACES[courtPace]?.seconds || 0,
  };
  renderCourt();
  startCourtTimer();
}

function decideCourt(decision) {
  if (!court || court.ruling) return;
  stopCourtTimer();
  const c = court.cases[court.index];
  const result = judgeCase(c, decision);
  state = applyAnswer(state, c.question, result.chosenIndex);
  save();
  gainXP(result.correct ? 'court_correct' : 'court_wrong');
  court.decisions[court.index] = { ...result, decision };
  court.ruling = true;
  renderCourt();
}

function renderCourt() {
  if (!court) { renderCourtSetup(); return; }
  const prog = courtProgress(court.cases, court.decisions);
  if (prog.finished && !court.ruling) { renderCourtSummary(prog); return; }
  renderCourtRun(prog);
}

function courtSceneSVG(ruling) {
  const gavel = ruling ? '<g transform="rotate(-28 480 126)"><rect x="470" y="106" width="20" height="8" rx="3" fill="#7a4a22"/><rect x="454" y="94" width="52" height="14" rx="4" fill="#5b3315"/></g>' : '';
  return `<svg class="court-scene" viewBox="0 0 960 340" role="img" aria-label="Salle d’audience : le juge, l’accusation, la défense et le jury">
    <rect width="960" height="340" fill="#f5e9d6"/>
    <rect y="230" width="960" height="110" fill="#d9b58b"/>
    <path d="M0 230H960M0 260H960M0 295H960M0 330H960" stroke="#b98d60" stroke-width="2"/>
    <path d="M120 230L40 340M320 230L280 340M640 230L680 340M840 230L920 340" stroke="#b98d60" stroke-width="2"/>
    <rect y="196" width="960" height="34" fill="#8c5e3c"/>
    <rect x="60" y="34" width="120" height="118" rx="6" fill="#cfe4ef" stroke="#8c5e3c" stroke-width="8"/>
    <path d="M120 34V152M60 93H180" stroke="#8c5e3c" stroke-width="6"/>
    <path d="M70 44L110 84" stroke="#fff" stroke-width="4" opacity=".6"/>
    <rect x="780" y="34" width="120" height="118" rx="6" fill="#cfe4ef" stroke="#8c5e3c" stroke-width="8"/>
    <path d="M840 34V152M780 93H900" stroke="#8c5e3c" stroke-width="6"/>
    <!-- Strade du juge -->
    <rect x="340" y="140" width="280" height="84" rx="8" fill="#5b3a1e"/>
    <rect x="356" y="152" width="248" height="58" rx="4" fill="#1f4d3f"/>
    <rect x="330" y="126" width="300" height="18" rx="6" fill="#7a4a22"/>
    <!-- Juge -->
    <circle cx="480" cy="92" r="28" fill="#f0c9a0"/>
    <path d="M452 86c0-26 14-36 28-36s28 10 28 36c-6-10-14-14-28-14s-22 4-28 14z" fill="#eef0f2"/>
    <circle cx="450" cy="92" r="11" fill="#eef0f2"/><circle cx="510" cy="92" r="11" fill="#eef0f2"/>
    <circle cx="471" cy="93" r="2.5" fill="#2c241c"/><circle cx="489" cy="93" r="2.5" fill="#2c241c"/>
    <path d="M468 106q12 8 24 0" stroke="#8c5e3c" stroke-width="2.5" fill="none"/>
    <rect x="444" y="118" width="72" height="40" rx="10" fill="#2b2b33"/>
    <path d="M470 118l10 18 10-18" fill="#fff"/>
    ${gavel}
    <!-- Barre des témoins -->
    <rect x="620" y="176" width="120" height="54" rx="6" fill="#7a4a22"/>
    <rect x="632" y="184" width="96" height="42" rx="4" fill="#c99a6b"/>
    <circle cx="680" cy="146" r="22" fill="#e8b98e"/>
    <path d="M658 146c0-22 10-30 22-30s22 8 22 30c-8-8-14-10-22-10s-14 2-22 10z" fill="#4a3426"/>
    <circle cx="672" cy="146" r="6" fill="none" stroke="#3a3128" stroke-width="2"/><circle cx="688" cy="146" r="6" fill="none" stroke="#3a3128" stroke-width="2"/>
    <path d="M678 146h4" stroke="#3a3128" stroke-width="2"/>
    <path d="M662 168q18-14 36 0v22h-36z" fill="#3f7d6a"/>
    <!-- Accusation (gauche) -->
    <rect x="96" y="212" width="206" height="62" rx="8" fill="#6b4423"/>
    <rect x="108" y="220" width="182" height="46" rx="4" fill="#c99a6b"/>
    <circle cx="200" cy="184" r="22" fill="#f0c9a0"/>
    <path d="M178 184c0-22 10-28 22-28s22 6 22 28c-8-8-14-10-22-10s-14 2-22 10z" fill="#2c241c"/>
    <path d="M186 206q14-14 28 0v18h-28z" fill="#33404f"/>
    <path d="M197 206l3 14 3-14" fill="#c0392b"/>
    <rect x="236" y="196" width="44" height="28" rx="3" fill="#f8f3e8" stroke="#8c5e3c" stroke-width="2"/>
    <!-- Défense / joueur (droite) -->
    <rect x="658" y="212" width="206" height="62" rx="8" fill="#6b4423"/>
    <rect x="670" y="220" width="182" height="46" rx="4" fill="#c99a6b"/>
    <circle cx="760" cy="184" r="22" fill="#f0c9a0"/>
    <path d="M738 184c0-22 10-28 22-28s22 6 22 28c-8-8-14-10-22-10s-14 2-22 10z" fill="#5b3a1e"/>
    <path d="M746 206q14-14 28 0v18h-28z" fill="#33404f"/>
    <path d="M757 206l3 14 3-14" fill="#2b6cb0"/>
    <rect x="694" y="196" width="44" height="28" rx="3" fill="#f8f3e8" stroke="#8c5e3c" stroke-width="2"/>
    <!-- Jury (6 têtes) -->
    <rect x="366" y="264" width="228" height="56" rx="8" fill="#6b4423"/>
    <rect x="374" y="270" width="212" height="42" rx="4" fill="#b48355"/>
    ${[0,1,2,3,4,5].map((i) => {
      const x = 398 + i * 33;
      const skin = ['#f0c9a0','#d9a57a','#b77b55','#f3d3b0','#c78e63','#e8b98e'][i];
      const hair = ['#2c241c','#5b3a1e','#1f1a16','#8c5e3c','#3a3128','#6b4a2f'][i];
      return `<circle cx="${x}" cy="252" r="12" fill="${skin}"/><path d="M${x-12} 252c0-14 6-19 12-19s12 5 12 19c-5-6-8-7-12-7s-7 1-12 7z" fill="${hair}"/><path d="M${x-14} 272q14-12 28 0v8h-28z" fill="${['#3f7d6a','#33404f','#7a4a22','#5b6b45','#33404f','#8c5e3c'][i]}"/>`;
    }).join('')}
    <!-- Balance -->
    <g stroke="#5b3a1e" stroke-width="4" fill="none">
      <path d="M900 62V108M880 108H920M880 108l-12 22h24zM920 108l-12 22h24z"/>
      <circle cx="900" cy="58" r="6" fill="#c9a227"/>
    </g>
  </svg>`;
}

function renderCourtRun(prog) {
  $('#court-setup').hidden = true;
  $('#court-run').hidden = false;
  const c = court.cases[court.index];
  const q = c.question;
  const ch = chapterById(q.chapterId);
  const ruling = court.ruling ? court.decisions[court.index] : null;
  const clock = PACES[court.pace]?.seconds ? `<span class="court-clock" id="court-clock">${Math.max(0, court.left)} s</span>` : '';
  const grounds = GROUNDS.map((g) => `<button type="button" class="court-ground" data-action="court-object" data-ground="${g.id}" ${court.ruling ? 'disabled' : ''}><strong>Objection : ${esc(g.label)}</strong><span>${esc(g.hint)}</span></button>`).join('');

  $('#court-run').innerHTML = `
    <div class="court-game">
      <div class="court-hud">
        <div class="court-bar-id"><span class="badge badge-track">Dossier ${c.no} / ${court.cases.length}</span> ${chapterBadge(q.chapterId)} <span>${esc(trackLabel(trackOf(ch || { id: q.chapterId })))}</span></div>
        <div class="court-meters">
          <span class="court-jury">Jury <strong>${prog.jury}</strong> / ${COURT.target}</span>
          <div class="bar ${prog.jury < COURT.target ? 'mid' : ''}" aria-hidden="true"><span style="width:${Math.min(100, Math.round(prog.jury))}%"></span></div>
          <span class="court-warnings" title="Avertissements">${'●'.repeat(prog.warnings)}${'○'.repeat(COURT.warnings - prog.warnings)}</span>
          ${clock}
        </div>
      </div>
      ${ruling ? `<div class="court-verdict ${ruling.correct ? 'good' : 'bad'}" role="status">
        <h3>${ruling.correct ? '⚖️ ✓ ' : '⚡ ✗ '}${esc(ruling.verdict)}</h3>
        <p><strong>${esc(ruling.reason)}</strong></p>
        <p>${esc(q.explanation)}</p>
        <p class="muted">Bonne réponse : <strong>${esc(q.options[q.answer])}</strong> · Motif attendu pour une objection : <strong>${esc(GROUNDS.find((g) => g.id === ruling.goodGround)?.label || ruling.goodGround)}</strong></p>
        <p class="muted">${ruling.correct ? 'Dossier favorable au jury.' : 'Enregistrée dans Mes erreurs · la séance ciblée se met à jour.'}</p>
        ${ruling.correct ? '' : videoHelp(q.chapterId, q)}
        <button type="button" class="btn btn-secondary" data-action="court-next">${prog.finished ? 'Lire le verdict final →' : 'Dossier suivant →'}</button>
      </div>` : ''}
      <div class="court-stage">
        ${courtSceneSVG(ruling)}
        <div class="court-bubble court-bubble-witness">
          <span class="speaker">⚖️ L’ACCUSATION</span>
          <blockquote>« ${esc(q.options[c.assertedIndex])} »</blockquote>
        </div>
        <div class="court-bubble court-bubble-defender">
          <span class="speaker">🛡️ VOTRE DÉFENSE</span>
          <p>${esc(q.prompt)}</p>
        </div>
      </div>
      <div class="court-desk">
        <article class="court-evidence">
          <p class="eyebrow">📁 Pièce à conviction · ${esc(c.evidence.origin === 'eduscol' ? 'éduscol' : 'Vive les SVT')}</p>
          <h2>${esc(c.evidence.title)}</h2>
          <p>${esc(c.evidence.text)}</p>
          <p class="muted">${esc(ch?.title || q.chapterId)}</p>
          ${c.evidence.source ? `<p class="source-row"><a href="${esc(c.evidence.source)}" target="_blank" rel="noopener">Consulter la source officielle ↗</a></p>` : ''}
        </article>
        <article class="court-deposition">
          <p class="eyebrow">La déposition est-elle conforme à la pièce ?</p>
          <div class="court-actions">
            <button type="button" class="btn btn-primary" data-action="court-confirm" ${court.ruling ? 'disabled' : ''}>✓ Confirmer le dossier</button>
          </div>
          <p class="eyebrow court-object-title">⚡ Ou crier « Objection ! » sur le motif exact</p>
          <div class="court-grounds">${grounds}</div>
        </article>
      </div>
    </div>`;
}

function renderCourtSummary(prog) {
  $('#court-setup').hidden = true;
  $('#court-run').hidden = false;
  $('#court-run').innerHTML = `
    <div class="court-summary ${prog.won ? 'good' : 'bad'}">
      <p class="eyebrow">Verdict du jury · tirage ${court.seed}</p>
      <h2>${prog.won ? '⚖️ Verdict rendu : maîtrise confirmée !' : '⚖️ Audience ajournée : revoyez les pièces'}</h2>
      <div class="hero-ring"><strong>${prog.jury}</strong><span>points de jury / ${COURT.target} requis</span></div>
      <div class="bar ${prog.won ? '' : 'low'}" aria-hidden="true"><span style="width:${Math.min(100, prog.jury)}%"></span></div>
      <div class="stats-grid">
        <div class="stat-tile"><div class="stat-label">Dossiers gagnés</div><div class="stat-value">${prog.correct} / ${prog.total}</div></div>
        <div class="stat-tile"><div class="stat-label">Avertissements restants</div><div class="stat-value ${prog.warnings ? 'good' : 'bad'}">${prog.warnings} / ${COURT.warnings}</div></div>
        <div class="stat-tile"><div class="stat-label">Meilleure série</div><div class="stat-value">${prog.bestStreak}</div></div>
        <div class="stat-tile"><div class="stat-label">Erreurs ouvertes</div><div class="stat-value">${openMistakes(state).length}</div></div>
      </div>
      <div class="setup-actions">
        <button type="button" class="btn btn-primary" data-action="court-start">Rejouer ce tirage</button>
        <button type="button" class="btn btn-secondary" data-action="court-new">Nouveau tirage</button>
        <button type="button" class="btn btn-ghost" data-action="go-mistakes">Voir Mes erreurs</button>
      </div>
    </div>`;
}

function handleAction(action, el) {
  if (action === 'ai-explain-mistake') {
    const m = state.mistakes?.[el.dataset.id];
    const q = questionById(el.dataset.id);
    prefillAI('mistake', q?.chapterId || m?.chapterId || '', q ? `Pourquoi ai-je me trompé sur : ${q.prompt}` : '');
    session = null;
    setView('ai');
    return;
  }
  if (action.startsWith('ai-')) { handleAIAction(action, el); return; }
  if (action === 'go-ai') { session = null; setView('ai'); }
  else if (action === 'go-quiz') { session = null; setView('quiz'); }
  else if (action === 'go-court') { setView('court'); }
  else if (action === 'court-start') startCourt(courtSeed);
  else if (action === 'court-new') startCourt((courtSeed * 7 + 13) % 999999 || 2027);
  else if (action === 'court-confirm') decideCourt({ type: 'confirm' });
  else if (action === 'court-object') decideCourt({ type: 'object', groundId: el.dataset.ground });
  else if (action === 'court-next') {
    court.ruling = false;
    if (court.index + 1 < court.cases.length) court.index += 1;
    if (!courtProgress(court.cases, court.decisions).finished) startCourtTimer();
    renderCourt();
  }
  else if (action === 'go-mistakes') { session = null; setView('mistakes'); }
  else if (action === 'go-cards') { cardIndex = 0; cardQueue = []; setView('cards'); }
  else if (action === 'go-fiches') {
    session = null;
    ficheTrack = 'all'; ficheReviewOnly = false; ficheQuery = '';
    const ch = chapterById(el.dataset.chapter);
    if (ch) ficheQuery = ch.title.split('—')[0].trim();
    $('#fiche-search').value = ficheQuery;
    setView('fiches');
  }
  else if (action === 'start-filtered') startFiltered();
  else if (action === 'start-weak') startSession(buildSession(state, ALL_QUESTIONS, ALL_CHAPTERS, { mode: 'weak', limit: 12 }));
  else if (action === 'start-mistakes') startSession(buildSession(state, ALL_QUESTIONS, ALL_CHAPTERS, { mode: 'mistakes', limit: 30 }));
  else if (action === 'start-chapter') startFiltered('all', el.dataset.chapter);
  else if (action === 'choose' && session && !session.answered) {
    const idx = Number(el.dataset.index);
    const q = session.list[session.index];
    if (!q || !Number.isInteger(idx) || idx < 0 || idx >= q.options.length) return;
    const prevChoice = session.choiceIndex;
    const prevAnswered = session.answered;
    const prevState = state;
    session.choiceIndex = idx;
    session.answered = true;
    try {
      state = applyAnswer(state, q, idx);
      save();
      gainXP(idx === q.answer ? 'quiz_correct' : 'quiz_wrong');
      renderQuiz();
    } catch (err) {
      // 任何异常都回滚，避免 answered=true 但界面未刷新导致后续所有选项点不动
      session.choiceIndex = prevChoice;
      session.answered = prevAnswered;
      state = prevState;
      toast('Réponse non enregistrée, réessayez.');
      console.error('choose failed:', err);
    }
  }
  else if (action === 'next-question' && session) {
    if (session.index + 1 < session.list.length) {
      session.index += 1; session.choiceIndex = null; session.answered = false;
      renderQuiz();
    } else {
      session.done = true;
      renderQuiz();
    }
  }
  else if (action === 'quit-session') { session = null; setView('quiz'); }
  else if (action === 'toggle-mastered') {
    const m = state.mistakes[el.dataset.id];
    if (m) {
      const toMastered = m.status !== 'mastered';
      state = setMistakeMastered(state, el.dataset.id, toMastered); save();
      if (toMastered) gainXP('mistake_mastered');
      renderMistakes();
    }
  }
  else if (action === 'remove-mistake') { state = removeMistake(state, el.dataset.id); save(); renderMistakes(); }
  else if (action === 'toggle-fiche') { state = toggleFicheReview(state, el.dataset.id); save(); renderFiches(); }
  else if (action === 'more-fiches') { ficheLimit += 48; renderFiches(); }
  else if (action === 'more-sources') { sourceLimit += 8; renderKB(); }
  else if (action === 'card-flip') { cardFlipped = true; renderCards(); }
  else if (action === 'card-prev') { cardIndex = Math.max(0, cardIndex - 1); cardFlipped = false; renderCards(); }
  else if (action === 'card-next') { cardIndex = (cardIndex + 1) % Math.max(1, cardQueue.length); cardFlipped = false; renderCards(); }
  else if (action === 'card-know' || action === 'card-review') {
    const c = cardQueue[cardIndex];
    if (c) {
      const p = cardProgress();
      p[c.id] = action === 'card-know';
      saveCardProgress(p);
      if (action === 'card-review' && c.ficheId && !state.ficheReview[c.ficheId] && ALL_FICHES.some((f) => f.id === c.ficheId)) {
        state = toggleFicheReview(state, c.ficheId);
        save();
      }
    }
    cardIndex = (cardIndex + 1) % Math.max(1, cardQueue.length);
    cardFlipped = false;
    renderCards();
  }
  else if (action === 'manage-profiles') openProfileDialog();
  else if (action === 'cancel-profile') $('#profile-dialog').close();
  else if (action === 'add-level') {
    try {
      levelRegistry = addCustomLevel($('#custom-level-name').value, undefined, levelRegistry);
      $('#custom-level-name').value = '';
      renderProfileDialog();
      toast('Niveau ajouté.');
    } catch (err) { toast(err.message); }
  }
  else if (action === 'sync') triggerSync();
  else if (action === 'go-qcm-config') { session = null; setView('kb'); }
  else if (action === 'qcm-config-apply') applyQcmConfig(readQcmConfigForm());
  else if (action === 'delete-personal' && online) {
    fetch('/api/personal/' + encodeURIComponent(el.dataset.id), { method: 'DELETE' })
      .then(() => { toast('Note supprimée. Actualisation du catalogue…'); pollSync(); renderKB(); });
  }
  else if (action === 'export') {
    const payload = { ...JSON.parse(exportJSON(state)), profile: me, progression: JSON.parse(exportProgress(progress)) };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `revisfamille-${activeId()}.json`; a.click();
    URL.revokeObjectURL(a.href);
  }
  else if (action === 'import') $('#import-file').click();
  else if (action === 'reset') $('#confirm-dialog').showModal();
  else if (action === 'cancel-reset') $('#confirm-dialog').close();
  else if (action === 'confirm-reset') {
    state = emptyState(); saveCardProgress({}); save(); session = null; stopCourtTimer(); court = null; $('#confirm-dialog').close(); render();
    toast('Progression réinitialisée.');
  } else if (action === 'cancel-import') $('#import-dialog').close();
  else if (action === 'confirm-import' && pendingImport) {
    state = pendingImport; pendingImport = null;
    if (pendingProgress) { progress = pendingProgress; pendingProgress = null; saveProgress(); }
    save(); session = null; $('#import-dialog').close(); render();
    toast('Progression importée.');
  }
}

document.addEventListener('click', (e) => {
  const pa = e.target.closest('[data-profile-action]');
  if (pa) {
    const id = pa.dataset.id, kind = pa.dataset.profileAction;
    if (kind === 'activate') { switchProfile(id); $('#profile-dialog').close(); }
    else if (kind === 'edit') {
      const p = profiles.find((x) => x.id === id);
      if (p) {
        editingProfileId = id;
        $('#profile-form-title').textContent = `Modifier ${p.name}`;
        $('#profile-name').value = p.name;
        $('#profile-level').value = p.level;
        $('#profile-qcm').value = String(p.qcmPerChapter);
        $('#profile-submit').textContent = 'Mettre à jour';
        $('#profile-name').focus();
      }
    } else if (kind === 'delete') {
      try {
        deleteProfile(id, undefined, levelRegistry);
        profiles = loadProfiles(undefined, levelRegistry);
        me = activeProfile(profiles);
        renderProfileDialog(); renderProfileBar(); render();
        toast('Profil supprimé.');
      } catch (err) { toast(err.message); }
    }
    return;
  }
  const tab = e.target.closest('.tab');
  if (tab) { setView(tab.dataset.view); return; }
  const act = e.target.closest('[data-action]');
  if (act) { handleAction(act.dataset.action, act); return; }
  const mf = e.target.closest('[data-mistake-filter]');
  if (mf) {
    mistakeFilter = mf.dataset.mistakeFilter;
    $$('[data-mistake-filter]').forEach((x) => x.classList.toggle('chip-active', x === mf));
    renderMistakes(); return;
  }
  const ft = e.target.closest('[data-fiche-track]');
  if (ft) {
    ficheTrack = ft.dataset.ficheTrack; ficheReviewOnly = false; ficheLimit = 48;
    $$('[data-fiche-track], [data-fiche-review]').forEach((x) => x.classList.toggle('chip-active', x === ft));
    renderFiches(); return;
  }
  const fr = e.target.closest('[data-fiche-review]');
  if (fr) {
    ficheReviewOnly = true; ficheTrack = 'all'; ficheLimit = 48;
    $$('[data-fiche-track], [data-fiche-review]').forEach((x) => x.classList.toggle('chip-active', x === fr));
    renderFiches(); return;
  }
  const qp = e.target.closest('[data-qcm-preset]');
  if (qp) {
    const el = $('#qcm-per-chapter');
    if (el) el.value = qp.dataset.qcmPreset;
    const out = $('#qcm-per-chapter-val');
    if (out) out.value = qp.dataset.qcmPreset;
    $$('[data-qcm-preset]').forEach((x) => x.classList.toggle('chip-active', x === qp));
    return;
  }
  const qt = e.target.closest('[data-quiz-track]');
  if (qt) {
    quizTrack = qt.dataset.quizTrack;
    try { localStorage.setItem(`revisstl.track.v1.${activeId()}`, quizTrack); } catch {}
    state = { ...state, prefs: { ...state.prefs, chapterId: 'all' } };
    save(); renderQuiz(); return;
  }
  const ct = e.target.closest('[data-card-track]');
  if (ct) {
    cardTrack = ct.dataset.cardTrack; cardIndex = 0; cardQueue = [];
    $$('[data-card-track]').forEach((x) => x.classList.toggle('chip-active', x === ct));
    renderCards(); return;
  }
  const crt = e.target.closest('[data-court-track]');
  if (crt) {
    courtTrack = crt.dataset.courtTrack;
    $$('[data-court-track]').forEach((x) => x.classList.toggle('chip-active', x === crt));
    renderCourtSetup(); return;
  }
});

// 键盘 1–4 答题（与 README 一致）；不拦截 Enter/Espace，保留按钮原生激活
document.addEventListener('keydown', (e) => {
  if (view !== 'quiz' || !session || session.answered || session.done) return;
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (!/^[1-4]$/.test(e.key)) return;
  const btn = document.querySelector(`.options .option[data-index="${Number(e.key) - 1}"]`);
  if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'profile-select') { switchProfile(e.target.value); return; }
  if (e.target.id === 'quiz-chapter') { state = { ...state, prefs: { ...state.prefs, chapterId: e.target.value } }; save(); renderQuiz(); }
  else if (e.target.id === 'quiz-limit') { quizLimit = Number(e.target.value) || 10; try { localStorage.setItem(`revisstl.limit.v1.${activeId()}`, String(quizLimit)); } catch {} }
  else if (e.target.id === 'court-pace') { courtPace = e.target.value; }
  else if (e.target.id === 'court-limit') { courtLimit = Number(e.target.value) || COURT.caseCount; }
  else if (e.target.id === 'court-seed') { courtSeed = Number(e.target.value) || 2026; }
  else if (e.target.id === 'qcm-per-chapter') {
    const out = $('#qcm-per-chapter-val'); if (out) out.value = e.target.value;
    $$('[data-qcm-preset]').forEach((x) => x.classList.toggle('chip-active', Number(x.dataset.qcmPreset) === Number(e.target.value)));
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'fiche-search') { ficheQuery = e.target.value; ficheLimit = 48; renderFiches(); }
  else if (e.target.id === 'qcm-per-chapter') {
    const out = $('#qcm-per-chapter-val'); if (out) out.value = e.target.value;
    $$('[data-qcm-preset]').forEach((x) => x.classList.toggle('chip-active', Number(x.dataset.qcmPreset) === Number(e.target.value)));
  }
});

$('#personal-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!online) { toast('Lancez 一键启动.bat pour enregistrer vos notes.'); return; }
  const payload = {
    title: $('#personal-title').value.trim(),
    content: $('#personal-content').value.trim(),
    subject: $('#personal-subject').value,
    source: $('#personal-source').value.trim(),
  };
  fetch('/api/personal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    .then((r) => r.json()).then((d) => {
      if (d.error) { toast(d.error); return; }
      $('#personal-form').reset();
      toast('Fiche ajoutée. Catalogue en cours de mise à jour…');
      pollSync();
    }).catch(() => toast('Enregistrement impossible.'));
});

$('#profile-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const payload = {
    name: $('#profile-name').value.trim(),
    level: $('#profile-level').value,
    qcmPerChapter: Number($('#profile-qcm').value) || 3,
    labo3d: true,
  };
  try {
    if (editingProfileId) updateProfile(editingProfileId, payload, undefined, levelRegistry);
    else createProfile(payload, undefined, levelRegistry);
    profiles = loadProfiles(undefined, levelRegistry);
    me = activeProfile(profiles);
    editingProfileId = null;
    $('#profile-form').reset();
    $('#profile-form-title').textContent = 'Ajouter un élève';
    $('#profile-submit').textContent = 'Enregistrer';
    composeCatalog(); syncLevelFilters();
    renderProfileDialog(); renderProfileBar(); render();
    $('#profile-dialog').close();
    toast('Profil enregistré.');
  } catch (err) { toast(err.message); }
});

$('#import-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  file.text().then((text) => {
    try {
      pendingImport = importJSON(text);
      pendingProgress = null;
      try {
        const parsed = JSON.parse(text);
        if (parsed?.progression) pendingProgress = importProgress(JSON.stringify(parsed.progression));
      } catch {}
    } catch (err) { toast(err.message); e.target.value = ''; return; }
    $('#import-dialog-text').textContent = `Ce fichier contient ${pendingImport.answers.length} réponse(s) et ${Object.keys(pendingImport.mistakes).length} erreur(s). Il remplace vos données actuelles.`;
    $('#import-dialog').showModal();
    e.target.value = '';
  });
});

function updateSyncMeta(st) {
  const el = $('#sync-meta');
  if (!el) return;
  const updated = st?.sync?.updatedAt;
  if (updated) {
    const d = new Date(updated);
    const date = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR');
    el.textContent = `Base du ${date} · ${st.stats?.fiches || ALL_FICHES.length} fiches · ${st.sources || 0} sources`;
  } else if (online) {
    el.textContent = `Base locale · ${ALL_FICHES.length} fiches · éduscol + Vive les SVT`;
  } else {
    el.textContent = `Hors ligne · base locale (${ALL_FICHES.length} fiches) · lancez 一键启动.bat`;
  }
}

function showSyncBar(text, progress) {
  const bar = $('#sync-bar');
  bar.hidden = false;
  bar.innerHTML = `<div class="sync-bar-inner"><span>${esc(text)}</span><div class="bar"><span style="width:${progress}%"></span></div><strong>${progress}%</strong></div>`;
}
async function pollSync() {
  clearInterval(syncTimer);
  syncTimer = setInterval(async () => {
    try {
      const st = await fetch('/api/sync/status').then((r) => r.json());
      showSyncBar(st.step || 'Synchronisation', st.progress || 0);
      if (st.state === 'done' || st.state === 'error') {
        clearInterval(syncTimer);
        if (st.state === 'error') { toast('Échec de la mise à jour : ' + st.error); $('#sync-bar').hidden = true; return; }
        const stamp = Date.now();
        const fresh = await import('./kb/kb-data.js?t=' + stamp);
        const freshVideos = await import('./kb/videos-data.js?t=' + stamp);
        KB = fresh.KNOWLEDGE_BASE;
        AUTO_QCM = generateAutoQuestions(KB, qcmConfig);
        VIDEO_INDEX = freshVideos.VIDEO_INDEX;
        composeCatalog();
        $('#sync-bar').hidden = true;
        updateSyncMeta({ sync: { updatedAt: st.updatedAt }, stats: st.stats, sources: st.stats?.sources });
        render();
        toast(`Base à jour : ${ALL_CHAPTERS.length} modules, ${ALL_FICHES.length} fiches, ${ALL_CARDS.length} cartes.`);
      }
    } catch { clearInterval(syncTimer); $('#sync-bar').hidden = true; }
  }, 900);
}
async function triggerSync() {
  if (!online) { toast('Mode hors ligne : lancez 一键启动.bat pour activer la mise à jour en 1 clic.'); return; }
  showSyncBar('Démarrage de la synchronisation…', 2);
  await fetch('/api/sync', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(qcmConfig),
  }).then((r) => r.json());
  pollSync();
}

//android-bundle-start
function loadLocalBundle() {
  try {
    const raw = localStorage.getItem('revisstl.bundle.v1');
    if (!raw) return false;
    const b = JSON.parse(raw);
    if (!b?.knowledge?.chapters?.length) return false;
    KB = b.knowledge;
    if (b.videos?.chapters) VIDEO_INDEX = b.videos;
    if (b.qcmConfig) qcmConfig = normalizeQcmConfig(b.qcmConfig);
    AUTO_QCM = generateAutoQuestions(KB, qcmConfig);
    composeCatalog();
    return true;
  } catch { return false; }
}
window.__REVISSTL_SAVE_BUNDLE__ = (key, value) => {
  if (key !== 'qcmConfig') return;
  try {
    const raw = localStorage.getItem('revisstl.bundle.v1');
    if (raw) {
      const b = JSON.parse(raw);
      b.qcmConfig = value;
      localStorage.setItem('revisstl.bundle.v1', JSON.stringify(b));
    }
  } catch {}
};
//android-bundle-end

async function boot() {
  initAI({
    get online() { return online; },
    get me() { return me; },
    get state() { return state; },
    get levelRegistry() { return levelRegistry; },
    get ALL_CHAPTERS() { return ALL_CHAPTERS; },
    get ALL_QUESTIONS() { return ALL_QUESTIONS; },
    get ALL_FICHES() { return ALL_FICHES; },
    get ALL_CARDS() { return ALL_CARDS; },
    get VIDEO_INDEX() { return VIDEO_INDEX; },
    chapterById, questionById, openMistakes,
  }, toast);
  try {
    const [levels, ach] = await Promise.all([
      window.__REVISSTL_BUILTIN_LEVELS__ ? Promise.resolve(window.__REVISSTL_BUILTIN_LEVELS__) : fetch('kb/levels.json').then((r) => r.json()),
      window.__REVISSTL_BUILTIN_ACHIEVEMENTS__ ? Promise.resolve(window.__REVISSTL_BUILTIN_ACHIEVEMENTS__) : fetch('achievements.json').then((r) => r.json()),
    ]);
    if (levels?.levels?.length) { levelRegistry = levels; profiles = loadProfiles(undefined, levelRegistry); me = activeProfile(profiles); }
    if (ach?.badges?.length) setAchievements(ach);
  } catch {}
  renderProfileDialog();
  loadLocalBundle();
  render();
  try {
    const st = await fetch('/api/status').then((r) => r.json());
    online = true;
    updateSyncMeta(st);
    if (st.sync?.state === 'running') pollSync();
  } catch {
    online = false;
    updateSyncMeta(null);
  }
  await refreshAIConfig();
  if (view === 'ai') renderAI();
}
boot();
