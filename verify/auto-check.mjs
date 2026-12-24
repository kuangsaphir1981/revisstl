// Generated QCM and YouTube remediation index checks.
import assert from 'node:assert/strict';
import { KNOWLEDGE_BASE as KB } from '../kb/kb-data.js';
import { AUTO_QUESTIONS } from '../kb/qcm-auto.js';
import { VIDEO_INDEX } from '../kb/videos-data.js';
import { STL_QUESTIONS } from '../kb/stl-questions.js';
import { CHAPTERS as BASE_CHAPTERS, QUESTIONS as BASE_QUESTIONS } from '../data.js';

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};
const chapters = new Set([...BASE_CHAPTERS, ...KB.chapters].map((c) => c.id));
const allQuestions = [...STL_QUESTIONS, ...BASE_QUESTIONS, ...AUTO_QUESTIONS];

check('auto QCM: deterministic ids, unique options, valid answer and resolvable chapter', () => {
  assert.ok(AUTO_QUESTIONS.length >= 60, 'too few auto-generated questions');
  const ids = new Set();
  for (const q of AUTO_QUESTIONS) {
    assert.ok(q.auto === true && q.origin === 'kb-auto', `missing auto marker ${q.id}`);
    assert.ok(!ids.has(q.id), `duplicate auto id ${q.id}`);
    ids.add(q.id);
    assert.ok(chapters.has(q.chapterId) || q.chapterId.startsWith('stl-') || /^(chi|svt)-/.test(q.chapterId),
      `unresolved chapter ${q.id} -> ${q.chapterId}`);
    assert.equal(q.options.length, 4, `bad option count ${q.id}`);
    assert.equal(new Set(q.options).size, 4, `duplicate option ${q.id}`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `bad answer ${q.id}`);
    assert.ok(q.explanation.includes('Source'), `missing source attribution ${q.id}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(q.prompt + q.options.join(' ') + q.explanation), `CJK in ${q.id}`);
  }
});

check('question bank: auto and curated ids never collide', () => {
  assert.equal(allQuestions.length, new Set(allQuestions.map((q) => q.id)).size, 'question id collision');
});

check('video index: real YouTube ids and search URL for every chapter', () => {
  assert.equal(VIDEO_INDEX.searchUrl, 'https://www.youtube.com/results?search_query=');
  const entries = Object.entries(VIDEO_INDEX.chapters || {});
  assert.ok(entries.length >= 50, 'video index too small');
  let total = 0;
  for (const [chId, vids] of entries) {
    assert.ok(Array.isArray(vids) && vids.length >= 1, `empty video list ${chId}`);
    for (const v of vids) {
      assert.match(v.id, /^[A-Za-z0-9_-]{11}$/, `invalid YouTube id ${v.id} for ${chId}`);
      assert.ok(v.title && v.title.length > 5, `missing video title for ${chId}`);
      assert.ok(v.query && v.query.length > 5, `missing search query for ${chId}`);
      total += 1;
    }
  }
  assert.ok(total >= 100, 'too few indexed videos');
  console.log(`  (${entries.length} chapters, ${total} videos, ${AUTO_QUESTIONS.length} auto QCM)`);
});

console.log(`OK 3 auto-content checks over ${allQuestions.length} QCM`);
