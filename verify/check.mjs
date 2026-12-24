// Sampled property checks for the scoring / mistake-book / gap-detection core.
import assert from 'node:assert/strict';
import { CHAPTERS, QUESTIONS } from '../data.js';
import {
  emptyState, normalizeState, applyAnswer, setMistakeMastered, removeMistake,
  openMistakes, chapterStats, weakChapters, buildSession, exportJSON, importJSON,
} from '../logic.js';

const check = (name, fn) => {
  fn();
  console.log(`PASS ${name}`);
};

const wrongIndex = (q) => (q.answer + 1) % q.options.length;
const q0 = QUESTIONS[0];
const q1 = QUESTIONS[1];

check('state: fresh device is empty and normalized', () => {
  const s = emptyState();
  assert.equal(s.answers.length, 0);
  assert.deepEqual(s.mistakes, {});
  assert.deepEqual(normalizeState(null), s);
  assert.deepEqual(normalizeState({ answers: 'bad', mistakes: 5 }), s);
});

check('precondition: invalid choiceIndex is refused with an error', () => {
  const s = emptyState();
  for (const idx of [-1, 4, 1.5, NaN, null]) {
    assert.throws(() => applyAnswer(s, q0, idx), /Réponse invalide/);
  }
});

check('postcondition: wrong answer opens a mistake and right answer on it marks mastered', () => {
  let s = applyAnswer(emptyState(), q0, wrongIndex(q0));
  assert.equal(s.answers.length, 1);
  assert.equal(s.answers[0].correct, false);
  assert.equal(s.mistakes[q0.id].status, 'open');
  assert.equal(s.mistakes[q0.id].chosenIndex, wrongIndex(q0));
  s = applyAnswer(s, q0, wrongIndex(q0));
  assert.equal(s.mistakes[q0.id].attempts, 2);
  assert.equal(Object.keys(s.mistakes).length, 1);
  s = applyAnswer(s, q0, q0.answer);
  assert.equal(s.mistakes[q0.id].status, 'mastered');
  assert.equal(openMistakes(s).length, 0);
  assert.equal(s.answers.length, 3);
});

check('invariant: open mistakes equal distinct open question ids, mastery rate bounded', () => {
  let s = emptyState();
  for (let i = 0; i < QUESTIONS.length; i++) {
    const q = QUESTIONS[i];
    s = applyAnswer(s, q, i % 2 === 0 ? wrongIndex(q) : q.answer);
    const open = openMistakes(s);
    assert.equal(open.length, new Set(open.map((m) => m.questionId)).size);
    assert.equal(open.length, Object.values(s.mistakes).filter((m) => m.status === 'open').length);
    for (const c of CHAPTERS) {
      const st = chapterStats(s, c.id, QUESTIONS);
      assert.ok(st.rate >= 0 && st.rate <= 1);
      assert.ok(st.correct <= st.attempts);
    }
  }
  assert.equal(s.answers.length, QUESTIONS.length);
  assert.equal(openMistakes(s).length, 18);
});

check('transition: mastery toggles and removal keep history intact', () => {
  let s = applyAnswer(emptyState(), q0, wrongIndex(q0));
  s = setMistakeMastered(s, q0.id, true);
  assert.equal(openMistakes(s).length, 0);
  assert.equal(s.answers.length, 1);
  s = setMistakeMastered(s, q0.id, false);
  assert.equal(openMistakes(s).length, 1);
  s = removeMistake(s, q0.id);
  assert.equal(openMistakes(s).length, 0);
  assert.equal(s.answers.length, 1);
});

check('liveness: weak and mistake sessions are built from real gaps', () => {
  let s = emptyState();
  for (const q of QUESTIONS.slice(0, 3)) s = applyAnswer(s, q, wrongIndex(q));
  const mistakes = buildSession(s, QUESTIONS, CHAPTERS, { mode: 'mistakes' });
  assert.equal(mistakes.length, 3);
  assert.equal(new Set(mistakes.map((q) => q.id)).size, 3);
  const weak = buildSession(s, QUESTIONS, CHAPTERS, { mode: 'weak', limit: 10 });
  assert.equal(weak.length, 10);
  assert.ok(weak.some((q) => q.id === q0.id));
  const svt = buildSession(s, QUESTIONS, CHAPTERS, { mode: 'all', subject: 'svt', limit: 5 });
  assert.equal(svt.length, 5);
  assert.ok(svt.every((q) => CHAPTERS.find((c) => c.id === q.chapterId)?.subject === 'svt'));
  assert.ok(weakChapters(s, CHAPTERS, QUESTIONS).length === CHAPTERS.length);
});

check('persistence: export/import round-trip and bad JSON refusal', () => {
  let s = applyAnswer(emptyState(), q1, wrongIndex(q1));
  assert.deepEqual(importJSON(exportJSON(s)), s);
  assert.throws(() => importJSON('{not json'), /JSON illisible/);
  assert.throws(() => importJSON('{"foo":1}'), /progression RévisBioChim/);
});

console.log(`OK 8 checks over ${QUESTIONS.length} questions and ${CHAPTERS.length} chapters`);
