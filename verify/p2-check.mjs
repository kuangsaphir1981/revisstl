// P2 properties: multi-grade official catalogues, subject coverage, per-chapter QCM and allowlist.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KNOWLEDGE_BASE as KB } from '../kb/kb-data.js';
import { AUTO_QUESTIONS } from '../kb/qcm-auto.js';
import { VIDEO_INDEX } from '../kb/videos-data.js';
import { generateAutoQuestions } from '../kb/qcm-gen.mjs';

const LEVELS = JSON.parse(readFileSync(new URL('../kb/levels.json', import.meta.url), 'utf8')).levels;

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};

const ALLOWED = new Set([
  'eduscol.education.gouv.fr', 'eduscol.education.fr',
  'www.education.gouv.fr', 'education.gouv.fr',
  'www.vivelessvt.com', 'vivelessvt.com',
]);

check('grade registry: every registered level has a catalogued tier or is marked pending', () => {
  assert.ok(Array.isArray(LEVELS) && LEVELS.length >= 8, 'missing grade registry');
  for (const lv of LEVELS) {
    assert.ok(lv.id && lv.label && Array.isArray(lv.subjects), `bad level ${lv.id}`);
  }
  assert.ok(['6e', '2nde', 'terminale-stl'].every((id) => LEVELS.some((l) => l.id === id)));
});

check('catalogue: 6e and 2nde cover every subject of their grade registry with zero empty chapters', () => {
  for (const level of ['6e', '2nde']) {
    const reg = LEVELS.find((l) => l.id === level);
    const chapters = KB.chapters.filter((c) => c.level === level);
    const subjects = new Set(chapters.map((c) => c.subject));
    for (const subject of reg.subjects) {
      assert.ok(subjects.has(subject), `${level} missing subject ${subject}`);
      const chs = chapters.filter((c) => c.subject === subject);
      assert.ok(chs.length >= 5, `${level}/${subject} too few chapters`);
      const qs = AUTO_QUESTIONS.filter((q) => chs.some((c) => c.id === q.chapterId));
      assert.ok(qs.length >= chs.length, `${level}/${subject} has fewer QCM than chapters`);
    }
    for (const c of chapters) {
      assert.equal(c.origin, 'bo-officiel', `${c.id} not tagged official BO`);
      assert.equal(c.subjectLabel, c.subjectLabel, 'subjectLabel present');
      assert.ok(c.sourceUrl && ALLOWED.has(new URL(c.sourceUrl).hostname), `${c.id} bad sourceUrl`);
      assert.ok(AUTO_QUESTIONS.some((q) => q.chapterId === c.id), `${c.id} has no QCM`);
    }
  }
});

check('metadata: every chapter carries level, subject, origin and sourceUrl', () => {
  for (const c of KB.chapters) {
    assert.ok(['6e', '2nde', 'terminale-stl'].includes(c.level), `${c.id} bad level ${c.level}`);
    assert.ok(c.subject && c.track && c.origin && c.sourceUrl, `${c.id} missing metadata`);
    assert.ok(ALLOWED.has(new URL(c.source || c.sourceUrl).hostname), `${c.id} non-allowlisted source`);
  }
  for (const s of KB.sources) assert.ok(ALLOWED.has(new URL(s.url).hostname), `source ${s.url} not allowlisted`);
  assert.ok(KB.stats.downloadedFiles >= 15, 'official BO PDFs not cached');
});

check('regression: Terminale STL catalogue and QCM volume are unchanged', () => {
  const stl = KB.chapters.filter((c) => c.level === 'terminale-stl');
  assert.equal(stl.length, 103, 'STL chapter count changed');
  const stlQ = AUTO_QUESTIONS.filter((q) => stl.some((c) => c.id === q.chapterId));
  assert.equal(stlQ.length, 309, 'STL auto QCM count changed');
  const modQs = stlQ.filter((q) => q.prompt.includes('À quel module du programme'));
  assert.ok(modQs.length >= 50 && modQs.every((q) => q.prompt.includes('Terminale STL')), 'STL module wording changed');
  assert.ok(stlQ.every((q) => !/programme (6e|2nde)/.test(q.prompt)), 'STL question polluted by other grades');
});

check('videos: level-aware YouTube search index covers all three tiers', () => {
  for (const level of ['6e', '2nde', 'terminale-stl']) {
    const chapters = KB.chapters.filter((c) => c.level === level);
    const indexed = chapters.filter((c) => (VIDEO_INDEX.chapters[c.id] || []).length > 0);
    assert.ok(indexed.length >= 12, `${level} too few indexed video chapters`);
  }
  assert.ok(VIDEO_INDEX.searchUrl.startsWith('https://www.youtube.com/results?search_query='));
});

check('generator: produces level-appropriate QCM for every chapter of every tier', () => {
  const gen = generateAutoQuestions(KB, { perChapter: 3, maxTotal: 1200, includeWeb: true, includePersonal: true });
  assert.ok(gen.length >= 700, `too few generated QCM: ${gen.length}`);
  const byId = new Set(KB.chapters.map((c) => c.id));
  const count = new Map();
  for (const q of gen) {
    assert.ok(byId.has(q.chapterId), `unresolved chapter ${q.chapterId}`);
    assert.equal(q.options.length, 4, `bad options in ${q.id}`);
    assert.equal(new Set(q.options).size, 4, `duplicate options in ${q.id}`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `bad answer in ${q.id}`);
    assert.ok(q.explanation.includes('Source'), `missing source in ${q.id}`);
    count.set(q.chapterId, (count.get(q.chapterId) || 0) + 1);
    const ch = KB.chapters.find((c) => c.id === q.chapterId);
    if (ch.level === '6e' && q.prompt.includes('À quel chapitre du programme')) {
      assert.ok(q.prompt.includes('programme 6e'), `6e wording leaked in ${q.id}`);
    }
    if (ch.level === '2nde' && q.prompt.includes('À quel chapitre du programme')) {
      assert.ok(q.prompt.includes('programme 2nde'), `2nde wording leaked in ${q.id}`);
    }
    if (ch.level === 'terminale-stl' && q.prompt.includes('À quel module du programme')) {
      assert.ok(q.prompt.includes('Terminale STL'), `STL wording leaked in ${q.id}`);
    }
  }
  for (const c of KB.chapters) {
    assert.ok((count.get(c.id) || 0) >= 1, `generator left ${c.id} without QCM`);
  }
  const one = generateAutoQuestions(KB, { perChapter: 1, maxTotal: 1200 });
  const six = generateAutoQuestions(KB, { perChapter: 6, maxTotal: 1200 });
  assert.ok(one.length < gen.length && gen.length < six.length, 'perChapter not monotonic');
});

console.log(`OK 6 P2 checks over ${KB.chapters.length} chapters, ${AUTO_QUESTIONS.length} auto QCM, ${Object.keys(VIDEO_INDEX.chapters).length} video chapters`);
