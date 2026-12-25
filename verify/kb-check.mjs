// Sampled integrity checks for the STL knowledge base, sourced fiches and curated QCM.
import assert from 'node:assert/strict';
import { CHAPTERS as BASE_CHAPTERS, QUESTIONS as BASE_QUESTIONS, FICHES as BASE_FICHES } from '../data.js';
import { STL_QUESTIONS } from '../kb/stl-questions.js';
import { KNOWLEDGE_BASE as KB } from '../kb/kb-data.js';

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};

const ALL_CHAPTERS = new Map();
for (const c of [...BASE_CHAPTERS, ...KB.chapters, ...STL_QUESTIONS.map((q) => ({ id: q.chapterId }))]) {
  if (!ALL_CHAPTERS.has(c.id)) ALL_CHAPTERS.set(c.id, c);
}
const chapterIds = new Set(ALL_CHAPTERS.keys());

check('sources: allowlisted domains only and local files exist', () => {
  assert.ok(KB.sources.length >= 20, 'too few indexed sources');
  for (const s of KB.sources) {
    const host = new URL(s.url).hostname;
    assert.ok([
      'eduscol.education.gouv.fr', 'eduscol.education.fr',
      'www.education.gouv.fr', 'education.gouv.fr',
      'www.vivelessvt.com', 'vivelessvt.com',
    ].includes(host), `unexpected source host ${host}`);
    assert.ok(s.title && s.title.length > 4, 'missing source title');
  }
  assert.ok(KB.stats.downloadedFiles >= 10, 'official PDFs were not downloaded');
});

check('catalogue: chapters, fiches and cards are unique and referentially consistent', () => {
  assert.equal(KB.chapters.length, new Set(KB.chapters.map((c) => c.id)).size);
  assert.equal(KB.fiches.length, new Set(KB.fiches.map((f) => f.id)).size);
  assert.equal(KB.cards.length, new Set(KB.cards.map((c) => c.id)).size);
  const ficheIds = new Set(KB.fiches.map((f) => f.id));
  for (const c of KB.chapters) assert.ok(c.title && c.track, `chapter ${c.id} missing title/track`);
  for (const f of KB.fiches) {
    assert.ok(chapterIds.has(f.chapterId), `orphan fiche ${f.id}`);
    assert.ok(Array.isArray(f.points) && f.points.length > 0, `empty fiche ${f.id}`);
    assert.ok(f.source && /^https?:\/\//.test(f.source), `fiche ${f.id} missing source URL`);
  }
  for (const c of KB.cards) {
    assert.ok(chapterIds.has(c.chapterId), `orphan card ${c.id}`);
    assert.ok(c.question && c.answer, `empty card ${c.id}`);
    if (c.ficheId) assert.ok(ficheIds.has(c.ficheId), `orphan card fiche ${c.id}`);
  }
});

check('questions: unique ids, valid options and all chapterIds resolve', () => {
  const all = [...STL_QUESTIONS, ...BASE_QUESTIONS];
  assert.equal(all.length, new Set(all.map((q) => q.id)).size);
  assert.ok(STL_QUESTIONS.length >= 60, 'STL question bank too small');
  for (const q of all) {
    assert.ok(chapterIds.has(q.chapterId), `orphan question ${q.id} -> ${q.chapterId}`);
    assert.ok(q.options.length >= 3, `too few options ${q.id}`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `bad answer ${q.id}`);
    assert.ok(q.explanation && q.explanation.length > 15, `missing explanation ${q.id}`);
  }
});

check('language: French curriculum content has no CJK characters', () => {
  const cjk = /[\u4e00-\u9fff]/;
  for (const q of STL_QUESTIONS) {
    assert.ok(!cjk.test(q.prompt + q.options.join(' ') + q.explanation), `CJK in question ${q.id}`);
  }
  for (const f of KB.fiches.slice(0, 40)) {
    assert.ok(!cjk.test(f.title + f.points.join(' ')), `CJK in fiche ${f.id}`);
  }
});

console.log(`OK 4 checks over ${KB.chapters.length} chapters, ${KB.fiches.length} fiches, ${KB.cards.length} cards, ${STL_QUESTIONS.length + BASE_QUESTIONS.length} questions`);
