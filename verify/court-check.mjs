import assert from 'node:assert/strict';
import { CHAPTERS, QUESTIONS, FICHES } from '../data.js';
import { STL_QUESTIONS } from '../kb/stl-questions.js';
import { KNOWLEDGE_BASE } from '../kb/kb-data.js';
import { GROUNDS, PACES, COURT, buildCases, judgeCase, courtProgress } from '../court.js';

const chapters = [...CHAPTERS, ...(KNOWLEDGE_BASE.chapters || [])];
const fiches = [...FICHES, ...(KNOWLEDGE_BASE.fiches || [])];
const questions = [...STL_QUESTIONS, ...QUESTIONS];
let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`PASS ${name}`);
}

check('determinism: same seed + catalogue yields identical dossiers', () => {
  const a = buildCases(questions, chapters, fiches, { seed: 2026, limit: 8 });
  const b = buildCases(questions, chapters, fiches, { seed: 2026, limit: 8 });
  assert.deepEqual(a, b);
  assert.equal(a.length, 8);
  const c = buildCases(questions, chapters, fiches, { seed: 2027, limit: 8 });
  assert.notDeepEqual(a.map((x) => x.question.id), c.map((x) => x.question.id));
});

check('dossiers: mixed truth values, valid grounds and allowlisted evidence', () => {
  const allowed = ['eduscol.education.gouv.fr', 'www.vivelessvt.com', 'vivelessvt.com'];
  for (const seed of [1, 7, 2026, 424242]) {
    const cases = buildCases(questions, chapters, fiches, { seed, limit: 8 });
    assert.ok(cases.some((x) => x.isFalse), `seed ${seed} has no false deposition`);
    assert.ok(cases.some((x) => !x.isFalse), `seed ${seed} has no true deposition`);
    for (const c of cases) {
      assert.ok(GROUNDS.some((g) => g.id === c.groundId));
      assert.ok(c.evidence.title && c.evidence.text);
      const host = new URL(c.evidence.source).hostname;
      assert.ok(allowed.includes(host), `unexpected source host ${host}`);
      assert.equal(c.isFalse, c.assertedIndex !== c.question.answer);
    }
  }
});

check('judgement: confirm, objection and timeout map to correct mastery choices', () => {
  const cases = buildCases(questions, chapters, fiches, { seed: 2026, limit: 8 });
  for (const c of cases) {
    const q = c.question;
    const confirm = judgeCase(c, { type: 'confirm' });
    assert.equal(confirm.correct, !c.isFalse);
    const rightGround = judgeCase(c, { type: 'object', groundId: c.groundId });
    assert.equal(rightGround.correct, c.isFalse);
    const wrongGround = judgeCase(c, { type: 'object', groundId: 'definition' === c.groundId ? 'valeur' : 'definition' });
    assert.equal(wrongGround.correct, false);
    const timeout = judgeCase(c, { type: 'timeout' });
    assert.equal(timeout.correct, false);
    for (const r of [confirm, rightGround, wrongGround, timeout]) {
      assert.ok(Number.isInteger(r.chosenIndex) && r.chosenIndex >= 0 && r.chosenIndex < q.options.length);
      if (!r.correct) assert.notEqual(r.chosenIndex, q.answer, 'a wrong ruling must feed a wrong answer into the mistake book');
      else assert.equal(r.chosenIndex, q.answer, 'a correct ruling must credit the correct answer');
    }
  }
});

check('progress: jury, warnings and verdict thresholds are consistent', () => {
  const cases = buildCases(questions, chapters, fiches, { seed: 2026, limit: 8 });
  const allGood = cases.map(() => ({ correct: true }));
  const win = courtProgress(cases, allGood);
  assert.equal(win.finished, true);
  assert.equal(win.won, true);
  assert.equal(win.warnings, COURT.warnings);
  assert.equal(win.jury, 100);
  const allBad = cases.map(() => ({ correct: false }));
  const lose = courtProgress(cases, allBad);
  assert.equal(lose.finished, true);
  assert.equal(lose.won, false);
  assert.equal(lose.warnings, 0);
  assert.equal(lose.jury, 0);
  assert.ok(Object.keys(PACES).length >= 3);
});

console.log(`${checks} court checks passed`);
