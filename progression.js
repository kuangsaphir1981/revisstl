// RévisFamille — unified XP, level, titles and badges shared by every learning module.
// Pure functions; per-profile persistence is handled by profiles.js keys.
export const MAX_LEVEL = 20;
export const DEFAULT_ACHIEVEMENTS = {
  titles: [
    { minLevel: 1, label: 'Apprenti' },
    { minLevel: 5, label: 'Explorateur' },
    { minLevel: 10, label: 'Chercheur' },
    { minLevel: 16, label: 'Maître' },
  ],
  xpRules: {
    quiz_correct: 10, quiz_wrong: 2, mistake_mastered: 15,
    court_correct: 12, court_wrong: 3, atelier_order: 20,
    labo_complete: 25, game_clear: 30,
  },
  // Mirrors achievements.json so offline and Node checks work without fetch.
  badges: [
    { id: 'first-steps', metric: 'answers', target: 1 },
    { id: 'streak-5', metric: 'bestStreak', target: 5 },
    { id: 'quiz-50', metric: 'quizCorrect', target: 50 },
    { id: 'master-10', metric: 'mistakesMastered', target: 10 },
    { id: 'court-first', metric: 'courtCorrect', target: 1 },
    { id: 'atelier-first', metric: 'atelierOrders', target: 1 },
    { id: 'labo-first', metric: 'laboDone', target: 1 },
    { id: 'level-5', metric: 'level', target: 5 },
    { id: 'level-10', metric: 'level', target: 10 },
    { id: 'games-3', metric: 'gamesCleared', target: 3 },
  ],
};

let activeAchievements = DEFAULT_ACHIEVEMENTS;
export function setAchievements(cfg) {
  if (cfg && typeof cfg === 'object' && Array.isArray(cfg.badges)) activeAchievements = cfg;
  return activeAchievements;
}
export function getAchievements() { return activeAchievements; }

const CORRECT_REASONS = new Set(['quiz_correct', 'court_correct', 'mistake_mastered', 'atelier_order', 'labo_complete', 'game_clear']);
const STAT_FOR = {
  quiz_correct: 'quizCorrect', quiz_wrong: 'quizWrong',
  mistake_mastered: 'mistakesMastered', court_correct: 'courtCorrect',
  court_wrong: 'courtWrong', atelier_order: 'atelierOrders',
  labo_complete: 'laboDone', game_clear: 'gamesCleared',
};

export function emptyProgress() {
  return {
    version: 1, xp: 0, badges: [],
    stats: {
      answers: 0, quizCorrect: 0, quizWrong: 0, mistakesMastered: 0,
      courtCorrect: 0, courtWrong: 0, atelierOrders: 0, laboDone: 0,
      gamesCleared: 0, streak: 0, bestStreak: 0,
    },
    log: [],
  };
}

export function normalizeProgress(raw) {
  const base = emptyProgress();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const xp = Number.isFinite(Number(raw.xp)) ? Math.max(0, Math.round(Number(raw.xp))) : 0;
  const stats = { ...base.stats };
  for (const k of Object.keys(stats)) {
    const n = Number(raw.stats?.[k]);
    if (Number.isFinite(n)) stats[k] = Math.max(0, Math.round(n));
  }
  const badges = [...new Set(Array.isArray(raw.badges) ? raw.badges.filter((b) => typeof b === 'string') : [])];
  const log = Array.isArray(raw.log) ? raw.log.filter((e) => e && typeof e.reason === 'string' && Number.isFinite(Number(e.xp))).slice(-30) : [];
  return { version: 1, xp, badges, stats, log };
}

export function levelOf(xp) {
  const v = Math.max(0, Number(xp) || 0);
  let level = 1;
  while (level < MAX_LEVEL && v >= level * (level + 1) * 25) level += 1;
  return level;
}

export function xpForLevel(level) {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.round(Number(level) || 1)));
  return (l - 1) * l * 25;
}

export function titleOf(level, achievements = getAchievements()) {
  const titles = Array.isArray(achievements.titles) && achievements.titles.length ? achievements.titles : DEFAULT_ACHIEVEMENTS.titles;
  return titles.filter((t) => level >= t.minLevel).sort((a, b) => b.minLevel - a.minLevel)[0]?.label || 'Apprenti';
}

export function checkBadges(progress, achievements = getAchievements()) {
  const p = normalizeProgress(progress);
  const level = levelOf(p.xp);
  const earned = new Set(p.badges);
  for (const b of achievements.badges || []) {
    const metricValue = b.metric === 'level' ? level : (p.stats[b.metric] || 0);
    if (metricValue >= b.target) earned.add(b.id);
  }
  return { ...p, badges: [...earned] };
}

export function awardXP(progress, amount, reason, achievements = getAchievements()) {
  const p = normalizeProgress(progress);
  const gain = Number.isFinite(Number(amount)) ? Math.max(0, Math.round(Number(amount))) : 0;
  const beforeLevel = levelOf(p.xp);
  const beforeBadges = new Set(p.badges);
  p.xp += gain;
  p.stats.answers += 1;
  const stat = STAT_FOR[reason];
  if (stat) p.stats[stat] += 1;
  if (CORRECT_REASONS.has(reason)) {
    p.stats.streak += 1;
    p.stats.bestStreak = Math.max(p.stats.bestStreak, p.stats.streak);
  } else if (reason.endsWith('_wrong')) {
    p.stats.streak = 0;
  }
  p.log.push({ reason, xp: gain, at: new Date().toISOString() });
  p.log = p.log.slice(-30);
  const withBadges = checkBadges(p, achievements);
  return {
    progress: withBadges,
    gained: gain,
    leveledUp: levelOf(withBadges.xp) > beforeLevel,
    newBadges: withBadges.badges.filter((b) => !beforeBadges.has(b)),
  };
}

export function exportProgress(progress) {
  return JSON.stringify(normalizeProgress(progress), null, 2);
}

export function importProgress(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Fichier JSON illisible.'); }
  if (!parsed || typeof parsed !== 'object' || !Number.isFinite(Number(parsed.xp))) {
    throw new Error('Ce fichier ne contient pas de progression RévisFamille.');
  }
  return checkBadges(normalizeProgress(parsed));
}
