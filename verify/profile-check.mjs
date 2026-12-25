// RévisFamille P1 — 6 property classes for profiles.js and progression.js.
import assert from 'node:assert/strict';
import {
  loadProfiles, saveProfiles, activeProfileId, selectProfile, createProfile,
  updateProfile, deleteProfile, migrateLegacy, stateKey, progressKey,
  loadLevels, addCustomLevel, FALLBACK_LEVELS,
} from '../profiles.js';
import { emptyProgress, awardXP, levelOf, titleOf, normalizeProgress, checkBadges, importProgress } from '../progression.js';
import { emptyState, applyAnswer } from '../logic.js';

function storage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

// 1. state: defaults normalized, safe values
{
  const s = storage();
  const list = loadProfiles(s);
  assert.ok(list.length >= 3, 'three default profiles');
  assert.deepEqual(list.map((p) => p.id).sort(), ['2nde', '6e', 'terminale-stl']);
  for (const p of list) {
    assert.ok(p.name && p.level && p.icon && Array.isArray(p.subjects));
    assert.ok(p.qcmPerChapter >= 1 && p.qcmPerChapter <= 12);
  }
  const levels = loadLevels(s);
  for (const l of levels) {
    assert.ok(l.label && !/BBB|^\w+-[a-z]+$/.test(l.label), `human level label: ${l.label}`);
  }
  assert.ok(levels.find((l) => l.id === 'terminale-stl').label.includes('Lycée'), 'Terminale STL label is parent-readable');
  const raw = storage({ 'revisstl.profiles.v1': JSON.stringify([
    { id: 'weird', name: '  A  ', level: 'unknown', qcmPerChapter: 999, labo3d: 'no', subjects: null },
    { id: 'weird', name: 'dup', level: '6e' },
  ]) });
  const norm = loadProfiles(raw);
  assert.equal(norm.length, 1);
  assert.equal(norm[0].name, 'A');
  assert.equal(norm[0].level, FALLBACK_LEVELS[0].id);
  assert.equal(norm[0].qcmPerChapter, 12);
  assert.equal(norm[0].labo3d, false);
  console.log('PASS state: default profiles and normalization');
}

// 2. transitions: selectProfile switches namespace without touching other profiles
{
  const s = storage();
  const first = activeProfileId(s);
  const other = loadProfiles(s).find((p) => p.id !== first);
  const before = JSON.stringify(loadProfiles(s));
  const chosen = selectProfile(other.id, s);
  assert.equal(chosen.id, other.id);
  assert.equal(activeProfileId(s), other.id);
  assert.equal(JSON.stringify(loadProfiles(s)), before, 'profile list unchanged by selection');
  assert.throws(() => selectProfile('ghost', s), /Profil introuvable/);
  console.log('PASS transitions: selectProfile switches active profile safely');
}

// 3. preconditions: invalid creation refused without changing list
{
  const s = storage();
  const before = JSON.stringify(loadProfiles(s));
  for (const bad of [{ name: '', level: '6e' }, { name: 'X', level: 'nope' }, { name: '6e', level: '6e' }]) {
    assert.throws(() => createProfile(bad, s));
    assert.equal(JSON.stringify(loadProfiles(s)), before, 'list unchanged on refusal');
  }
  const created = createProfile({ name: 'Camille', level: '5e', qcmPerChapter: 4 }, s);
  assert.equal(created.id, 'camille');
  assert.equal(created.qcmPerChapter, 4);
  assert.equal(loadProfiles(s).length, 4);
  assert.notEqual(stateKey(created.id), stateKey('terminale-stl'));
  assert.throws(() => updateProfile(created.id, { level: 'inconnu' }, s));
  assert.equal(loadProfiles(s).length, 4);
  assert.throws(() => deleteProfile('ghost', s));
  console.log('PASS preconditions: invalid profile operations refused');
}

// 4. postconditions: awardXP exact gain, level/title recomputed
{
  const p0 = emptyProgress();
  const r = awardXP(p0, 37, 'quiz_correct');
  assert.equal(r.gained, 37);
  assert.equal(r.progress.xp, 37);
  assert.equal(r.progress.stats.quizCorrect, 1);
  assert.equal(r.progress.stats.streak, 1);
  assert.equal(levelOf(r.progress.xp), levelOf(37));
  assert.ok(titleOf(levelOf(r.progress.xp)));
  const bad = awardXP(r.progress, -99, 'quiz_wrong');
  assert.equal(bad.progress.xp, 37, 'negative XP ignored');
  assert.equal(bad.progress.stats.streak, 0, 'wrong answer resets streak');
  const frac = awardXP(bad.progress, 2.6, 'quiz_wrong');
  assert.equal(frac.progress.xp, 40, 'fractional XP rounded');
  assert.equal(importProgress('{"xp":12,"badges":["first-steps"]}').xp, 12);
  assert.throws(() => importProgress('not-json'));
  console.log('PASS postconditions: XP, level, streak and import normalized');
}

// 5. invariants: active exists, XP/badges monotonic, unique store keys
{
  const s = storage();
  let prog = emptyProgress();
  const a = createProfile({ name: 'Léa', level: '2nde' }, s);
  const b = createProfile({ name: 'Noé', level: '6e' }, s);
  assert.notEqual(stateKey(a.id), stateKey(b.id));
  assert.notEqual(progressKey(a.id), progressKey(b.id));
  for (let i = 0; i < 25; i++) prog = awardXP(prog, 10, 'quiz_correct').progress;
  prog = checkBadges(prog);
  assert.ok(prog.badges.includes('first-steps'));
  assert.ok(prog.badges.includes('streak-5'));
  const beforeXp = prog.xp, beforeBadges = prog.badges.length;
  const after = checkBadges(normalizeProgress({ ...prog, xp: 0, badges: [] }));
  assert.ok(after.xp >= 0);
  assert.ok(prog.xp === beforeXp && prog.badges.length === beforeBadges);
  assert.ok(loadProfiles(s).some((p) => p.id === activeProfileId(s)));
  deleteProfile(b.id, s);
  assert.ok(loadProfiles(s).some((p) => p.id === activeProfileId(s)), 'active always exists after delete');
  console.log('PASS invariants: active exists, keys unique, badges monotonic');
}

// 6. liveness: legacy migration preserves data, new profile answers first QCM
{
  const legacy = emptyState();
  const q = { id: 'q1', chapterId: 'stl-s1', options: ['a', 'b', 'c', 'd'], answer: 1 };
  const answered = applyAnswer(legacy, q, 1);
  const s = storage({ 'revisbiochim.v1': JSON.stringify(answered), 'revisstl.cards.v1': '{"fc-q-1":true}' });
  const m = migrateLegacy(s);
  assert.equal(m.migrated, true);
  assert.equal(JSON.parse(s.getItem(stateKey('terminale-stl'))).answers.length, 1);
  assert.equal(JSON.parse(s.getItem('revisstl.cards.v1.terminale-stl'))['fc-q-1'], true);
  assert.equal(s.getItem('revisbiochim.v1'), JSON.stringify(answered), 'legacy key kept');
  assert.equal(migrateLegacy(s).migrated, false, 'migration is idempotent');
  const fresh = createProfile({ name: 'Élève 6e', level: '6e' }, s);
  assert.equal(JSON.parse(s.getItem(stateKey(fresh.id)) || 'null'), null, 'new profile starts clean');
  const first = applyAnswer(emptyState(), q, 0);
  assert.equal(first.answers.length, 1);
  assert.equal(first.mistakes.q1.status, 'open');
  const levels = addCustomLevel('1re STI2D', s);
  assert.ok(levels.some((l) => l.id === '1re-sti2d'));
  console.log('PASS liveness: legacy migration + first answer + custom level');
}

console.log('ALL PROFILE/PROGRESSION PROPERTIES PASSED');
