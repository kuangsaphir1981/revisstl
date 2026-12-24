// Pure state and scoring logic for RévisBioChim.
export const STORAGE_KEY = 'revisbiochim.v1';

export function emptyState() {
  return {
    version: 1,
    answers: [],
    mistakes: {},
    ficheReview: {},
    prefs: { subject: 'all', chapterId: 'all' },
  };
}

export function normalizeState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const answers = Array.isArray(raw.answers)
    ? raw.answers.filter((a) => a && typeof a.questionId === 'string' && typeof a.chapterId === 'string' && Number.isInteger(a.choiceIndex) && a.choiceIndex >= 0 && typeof a.correct === 'boolean')
        .map((a) => ({ questionId: a.questionId, chapterId: a.chapterId, choiceIndex: a.choiceIndex, correct: a.correct, at: typeof a.at === 'string' ? a.at : '' }))
    : [];
  const mistakes = {};
  if (raw.mistakes && typeof raw.mistakes === 'object' && !Array.isArray(raw.mistakes)) {
    for (const [id, m] of Object.entries(raw.mistakes)) {
      if (!m || typeof m !== 'object' || typeof m.questionId !== 'string' || typeof m.chapterId !== 'string') continue;
      mistakes[id] = {
        questionId: id,
        chapterId: m.chapterId,
        chosenIndex: Number.isInteger(m.chosenIndex) && m.chosenIndex >= 0 ? m.chosenIndex : 0,
        attempts: Number.isInteger(m.attempts) && m.attempts > 0 ? m.attempts : 1,
        status: m.status === 'mastered' ? 'mastered' : 'open',
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : '',
        updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : '',
      };
    }
  }
  const ficheReview = {};
  if (raw.ficheReview && typeof raw.ficheReview === 'object' && !Array.isArray(raw.ficheReview)) {
    for (const [id, val] of Object.entries(raw.ficheReview)) if (val === true) ficheReview[id] = true;
  }
  const prefs = {
    subject: raw.prefs?.subject === 'svt' || raw.prefs?.subject === 'chimie' ? raw.prefs.subject : 'all',
    chapterId: typeof raw.prefs?.chapterId === 'string' ? raw.prefs.chapterId : 'all',
  };
  return { version: 1, answers, mistakes, ficheReview, prefs };
}

function clone(state) {
  return {
    version: 1,
    answers: state.answers.slice(),
    mistakes: Object.fromEntries(Object.entries(state.mistakes).map(([k, v]) => [k, { ...v }])),
    ficheReview: { ...state.ficheReview },
    prefs: { ...state.prefs },
  };
}

export function applyAnswer(state, question, choiceIndex, now = new Date().toISOString()) {
  if (!question || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.options.length) {
    throw new Error('Réponse invalide.');
  }
  const next = clone(normalizeState(state));
  const correct = choiceIndex === question.answer;
  next.answers.push({ questionId: question.id, chapterId: question.chapterId, choiceIndex, correct, at: now });
  const existing = next.mistakes[question.id];
  if (!correct) {
    next.mistakes[question.id] = {
      questionId: question.id,
      chapterId: question.chapterId,
      chosenIndex: choiceIndex,
      attempts: existing ? existing.attempts + 1 : 1,
      status: 'open',
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };
  } else if (existing) {
    next.mistakes[question.id] = { ...existing, attempts: existing.attempts + 1, status: 'mastered', updatedAt: now };
  }
  return next;
}

export function setMistakeMastered(state, questionId, mastered = true, now = new Date().toISOString()) {
  const next = clone(normalizeState(state));
  const m = next.mistakes[questionId];
  if (!m) return next;
  next.mistakes[questionId] = { ...m, status: mastered ? 'mastered' : 'open', updatedAt: now };
  return next;
}

export function removeMistake(state, questionId) {
  const next = clone(normalizeState(state));
  delete next.mistakes[questionId];
  return next;
}

export function toggleFicheReview(state, ficheId) {
  const next = clone(normalizeState(state));
  if (next.ficheReview[ficheId]) delete next.ficheReview[ficheId];
  else next.ficheReview[ficheId] = true;
  return next;
}

export function openMistakes(state) {
  return Object.values(normalizeState(state).mistakes).filter((m) => m.status === 'open');
}

export function chapterStats(state, chapterId, questions) {
  const s = normalizeState(state);
  const rows = s.answers.filter((a) => a.chapterId === chapterId);
  const attempts = rows.length;
  const correct = rows.filter((a) => a.correct).length;
  const open = Object.values(s.mistakes).filter((m) => m.chapterId === chapterId && m.status === 'open').length;
  const totalQuestions = questions.filter((q) => q.chapterId === chapterId).length;
  return { attempts, correct, rate: attempts ? correct / attempts : 0, open, totalQuestions };
}

export function weakChapters(state, chapters, questions) {
  const s = normalizeState(state);
  return chapters.map((c) => ({ chapter: c, stats: chapterStats(s, c.id, questions) }))
    .sort((a, b) => {
      if (a.stats.attempts > 0 && b.stats.attempts === 0) return -1;
      if (a.stats.attempts === 0 && b.stats.attempts > 0) return 1;
      if (a.stats.rate !== b.stats.rate) return a.stats.rate - b.stats.rate;
      return b.stats.open - a.stats.open;
    });
}

export function moduleOf(id) {
  return String(id || '').replace(/\.\d+$/, '');
}

// Official programmes use fine-grained chapters (S3.2, T9.1) while the curated
// QCM bank is tagged at module level (stl-s3). A sub-section inherits module
// questions; a module includes every sub-section's questions.
export function questionsForChapter(chapterId, questions) {
  if (!chapterId || chapterId === 'all') return questions.slice();
  const module = moduleOf(chapterId);
  const isSub = module !== chapterId;
  return questions.filter((q) => q.chapterId === chapterId
    || (isSub ? q.chapterId === module : q.chapterId.startsWith(`${module}.`)));
}

export function buildSession(state, questions, chapters, { mode = 'all', subject = 'all', chapterId = 'all', limit = 10 } = {}) {
  const s = normalizeState(state);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const subjectOf = (id) => chapters.find((c) => c.id === id)?.subject;
  let pool = questions.slice();

  if (mode === 'mistakes') {
    const openIds = openMistakes(s).map((m) => m.questionId);
    pool = openIds.map((id) => byId.get(id)).filter(Boolean);
  } else if (mode === 'weak') {
    const openIds = openMistakes(s).map((m) => m.questionId);
    const weakIds = weakChapters(s, chapters, questions)
      .filter((x) => x.stats.attempts === 0 || x.stats.rate < 0.7 || x.stats.open > 0)
      .map((x) => x.chapter.id);
    const seen = new Set();
    pool = [...openIds, ...questions.filter((q) => weakIds.includes(q.chapterId)).map((q) => q.id)]
      .filter((id) => !seen.has(id) && seen.add(id) && byId.has(id))
      .map((id) => byId.get(id));
  } else {
    if (subject !== 'all') pool = pool.filter((q) => subjectOf(q.chapterId) === subject);
    if (chapterId !== 'all') pool = questionsForChapter(chapterId, pool);
  }
  return pool.slice(0, Math.max(1, limit));
}

export function exportJSON(state) {
  return JSON.stringify(normalizeState(state), null, 2);
}

export function importJSON(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Fichier JSON illisible.'); }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.answers) || typeof parsed.mistakes !== 'object') {
    throw new Error('Ce fichier ne contient pas de progression RévisBioChim.');
  }
  return normalizeState(parsed);
}
