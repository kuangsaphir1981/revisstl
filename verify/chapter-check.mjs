// Chapter ↔ question resolution checks for fine-grained official STL sections.
import assert from 'node:assert/strict';
import { KNOWLEDGE_BASE as KB } from '../kb/kb-data.js';
import { STL_QUESTIONS } from '../kb/stl-questions.js';
import { CHAPTERS as BASE_CHAPTERS, QUESTIONS as BASE_QUESTIONS } from '../data.js';
import { emptyState, buildSession, moduleOf, questionsForChapter } from '../logic.js';

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};
const chapters = [...BASE_CHAPTERS, ...KB.chapters];
const questions = [...STL_QUESTIONS, ...BASE_QUESTIONS];
const state = emptyState();

check('moduleOf: fine-grained sections resolve to their parent module', () => {
  assert.equal(moduleOf('stl-s3.2'), 'stl-s3');
  assert.equal(moduleOf('stl-t9.10'), 'stl-t9');
  assert.equal(moduleOf('stl-s3'), 'stl-s3');
  assert.equal(moduleOf('chi-acides'), 'chi-acides');
});

check('questionsForChapter: module and sub-section resolve symmetrically', () => {
  const stlS = questions.filter((q) => q.chapterId === 'stl-s3');
  assert.ok(stlS.length > 0, 'no STL S3 questions in the curated bank');
  assert.equal(questionsForChapter('stl-s3.2', stlS).length, stlS.length);
  assert.equal(questionsForChapter('stl-s3', stlS).length, stlS.length);
  assert.equal(questionsForChapter('stl-s4', stlS).length, 0);
  assert.equal(questionsForChapter('stl-s3.2', [{ chapterId: 'stl-s3.2' }, { chapterId: 'stl-s3.3' }]).length, 1);
});

check('buildSession: a fine-grained official chapter never yields an empty QCM', () => {
  const official = chapters.filter((c) => /^stl-[stl]\d+\.\d+$/.test(c.id));
  assert.ok(official.length >= 40, 'missing official S/T/L sub-sections');
  let covered = 0;
  for (const c of official) {
    const session = buildSession(state, questions, chapters, { chapterId: c.id, limit: 10 });
    if (session.length) covered += 1;
  }
  assert.equal(covered, official.length, `${official.length - covered} official chapters have no reachable QCM`);
});

console.log(`OK 3 chapter checks over ${chapters.length} chapters, ${questions.length} questions`);
