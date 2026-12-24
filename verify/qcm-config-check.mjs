// Configurable QCM generation checks.
import assert from 'node:assert/strict';
import { KNOWLEDGE_BASE as KB } from '../kb/kb-data.js';
import { generateAutoQuestions, normalizeQcmConfig, DEFAULT_QCM_CONFIG } from '../kb/qcm-gen.mjs';

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};

check('config: clamps out-of-range values and keeps booleans', () => {
  const c = normalizeQcmConfig({ perChapter: 99, maxTotal: -5, includeWeb: false, includePersonal: true });
  assert.equal(c.perChapter, 12);
  assert.equal(c.maxTotal, 20);
  assert.equal(c.includeWeb, false);
  assert.equal(c.includePersonal, true);
  assert.equal(normalizeQcmConfig({}).perChapter, DEFAULT_QCM_CONFIG.perChapter);
});

check('generation: volume grows with perChapter and respects maxTotal', () => {
  const one = generateAutoQuestions(KB, { perChapter: 1, maxTotal: 2000 });
  const three = generateAutoQuestions(KB, { perChapter: 3, maxTotal: 2000 });
  const six = generateAutoQuestions(KB, { perChapter: 6, maxTotal: 2000 });
  assert.ok(one.length >= 90 && three.length > one.length && six.length > three.length,
    `non-monotonic volume: ${one.length}, ${three.length}, ${six.length}`);
  const capped = generateAutoQuestions(KB, { perChapter: 12, maxTotal: 150 });
  assert.equal(capped.length, 150);
  for (const list of [one, three, six, capped]) {
    assert.equal(list.length, new Set(list.map((q) => q.id)).size, 'duplicate ids');
    const prompts = new Set();
    for (const q of list) {
      assert.equal(q.options.length, 4);
      assert.equal(new Set(q.options).size, 4);
      assert.ok(q.options.every((o) => typeof o === 'string' && o.length >= 1 && o.length <= 320 && !/https?:\/\/|[\u4e00-\u9fff]/.test(o)));
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4);
      assert.ok(['facile', 'moyen', 'difficile'].includes(q.difficulty), `bad difficulty ${q.difficulty}`);
      assert.ok(q.explanation.includes('Source') && q.explanation.length > 20);
      assert.ok(q.prompt.length >= 12 && !/[\u4e00-\u9fff]/.test(q.prompt));
      assert.ok(!prompts.has(q.prompt.toLowerCase()), `duplicate prompt ${q.prompt}`);
      prompts.add(q.prompt.toLowerCase());
      assert.ok(q.auto === true && q.origin === 'kb-auto');
      assert.ok(KB.chapters.some((c) => c.id === q.chapterId), `unresolved chapter ${q.chapterId}`);
    }
  }
});

check('generation: officialOnly and includePersonal filters apply', () => {
  const official = generateAutoQuestions(KB, { perChapter: 2, officialOnly: true });
  assert.ok(official.length > 0);
  assert.ok(official.every((q) => /^stl-[stl]\d+\.\d+$/.test(q.chapterId)), 'non-official chapter leaked');
  const noWeb = generateAutoQuestions(KB, { perChapter: 2, includeWeb: false });
  assert.ok(noWeb.every((q) => !/^(web-|pdf-)/i.test(q.chapterId)), 'web chapter leaked');
});

console.log('OK 3 configurable QCM generation checks');
