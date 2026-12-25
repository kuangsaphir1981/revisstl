// P3 AI assistant checks: config privacy, SSRF guard, prompt grounding, live mock completion.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {
  AI_CONFIG_FILE, validateBaseURL, readAIConfig, publicAIConfig,
  saveAIConfig, systemPromptFor, callModel, handleAIRequest,
} from '../ai-server.mjs';

const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};
const asyncCheck = async (name, fn) => {
  try { await fn(); console.log(`PASS ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message}`); throw err; }
};

const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

const hadFile = fs.existsSync(AI_CONFIG_FILE);
const original = hadFile ? fs.readFileSync(AI_CONFIG_FILE, 'utf-8') : null;
let mock = null;
let mockURL = '';
let lastAuth = '';
let lastBody = null;
let mockStatus = 200;

async function startMock() {
  mock = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      lastAuth = String(req.headers.authorization || '');
      lastBody = JSON.parse(data || '{}');
      if (mockStatus !== 200) { mockStatus = 200; return send(res, 401, { error: { message: 'Invalid API key' } }); }
      send(res, 200, {
        model: lastBody.model,
        choices: [{ message: { role: 'assistant', content: 'Réponse pédagogique de test en français.' } }],
      });
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  mockURL = `http://127.0.0.1:${mock.address().port}/v1`;
}

try {
  check('config: baseURL validation blocks SSRF and malformed addresses', () => {
    assert.equal(validateBaseURL('http://127.0.0.1:11434/v1/'), 'http://127.0.0.1:11434/v1');
    assert.equal(validateBaseURL('https://api.openai.com/v1'), 'https://api.openai.com/v1');
    for (const bad of ['http://192.168.1.10/v1', 'https://10.0.0.5/v1', 'http://localhost.local/v1',
      'ftp://example.com/v1', 'https://u:p@api.openai.com/v1', 'https://api.openai.com/v1?x=1']) {
      assert.throws(() => validateBaseURL(bad), `expected rejection: ${bad}`);
    }
  });

  check('config: public view never exposes the API key', () => {
    const pub = publicAIConfig({ provider: 'openai', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-SECRET123456' });
    assert.ok(!JSON.stringify(pub).includes('SECRET123456'));
    assert.equal(pub.hasKey, true);
    assert.equal(pub.keyMask, 'sk-••••56');
    assert.equal(pub.ready, true);
    assert.equal(publicAIConfig({ baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' }).ready, false);
    assert.equal(publicAIConfig({ baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.2', apiKey: '' }).ready, true);
    assert.equal(publicAIConfig({ baseURL: 'http://127.0.0.1:11434/v1', model: '', apiKey: '' }).ready, false);
  });

  check('prompt: French-first, level-aware and grounded in official notes', () => {
    const p6 = systemPromptFor('mistake', { level: '6e', levelLabel: '6e · Collège', chapterTitle: 'Fractions', notes: 'Une fraction représente une part.', sourceUrl: 'https://eduscol.education.fr/4356' });
    assert.ok(p6.includes('6e · Collège') && p6.includes('phrases courtes'));
    assert.ok(p6.includes('Une fraction représente une part.'));
    assert.ok(p6.includes('https://eduscol.education.fr/4356'));
    assert.ok(p6.includes('ne jamais inventer'));
    const pstl = systemPromptFor('chapter', { level: 'terminale-stl', levelLabel: 'Terminale STL', chapterTitle: 'S1.1 Métabolisme' });
    assert.ok(pstl.includes('Biochimie-biologie-biotechnologies'));
    assert.ok(pstl.includes('S1.1 Métabolisme'));
  });

  await startMock();
  await asyncCheck('proxy: saves key outside repo, sends Bearer header and returns completion', async () => {
    const pub = saveAIConfig({ provider: 'custom', baseURL: mockURL, model: 'mock-model', apiKey: 'sk-TESTKEY987654', temperature: 0.2 });
    assert.equal(pub.hasKey, true);
    assert.ok(!JSON.stringify(pub).includes('TESTKEY987654'));
    const out = await callModel(readAIConfig(), [{ role: 'user', content: 'Bonjour' }]);
    assert.equal(out.text, 'Réponse pédagogique de test en français.');
    assert.equal(lastAuth, 'Bearer sk-TESTKEY987654');
    assert.equal(lastBody.model, 'mock-model');
    assert.equal(lastBody.temperature, 0.2);
    assert.equal(lastBody.stream, false);
    assert.ok(out.latencyMs >= 0);
  });

  await asyncCheck('proxy: HTTP 401 produces a French actionable error', async () => {
    mockStatus = 401;
    await assert.rejects(() => callModel(readAIConfig(), [{ role: 'user', content: 'Bonjour' }]), /Clé API refusée/);
  });

  await asyncCheck('routes: /api/ai/chat enforces task and configuration, /api/ai/test works', async () => {
    saveAIConfig({ baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' });
    let code = 0, payload = null;
    const capture = (res, c, body) => { code = c; payload = body; };
    await handleAIRequest('/api/ai/chat', 'POST', { task: 'chapter', question: 'Qu’est-ce que l’ATP ?', context: { level: 'terminale-stl' } }, {}, capture);
    assert.equal(code, 409);
    assert.equal(payload.code, 'not-configured');
    await handleAIRequest('/api/ai/chat', 'POST', { task: 'inconnu', question: 'x' }, {}, capture);
    assert.equal(code, 400);
    await handleAIRequest('/api/ai/test', 'POST', { baseURL: mockURL, model: 'mock-model', apiKey: 'sk-TESTKEY987654' }, {}, capture);
    assert.equal(code, 200);
    assert.equal(payload.ok, true);
    assert.ok(payload.reply.includes('Réponse pédagogique'));
    saveAIConfig({ baseURL: mockURL, model: 'mock-model', apiKey: 'sk-TESTKEY987654' });
    await handleAIRequest('/api/ai/chat', 'POST', { task: 'mistake', question: 'Explique mon erreur', context: { level: '6e', levelLabel: '6e · Collège', notes: 'Notion de test' } }, {}, capture);
    assert.equal(code, 200);
    assert.equal(payload.mode, 'ai');
    assert.ok(lastBody.messages[0].content.includes('6e · Collège'));
    assert.ok(lastBody.messages[0].content.includes('Notion de test'));
  });

  check('privacy: key stored outside the repository and bundle has no AI config', () => {
    const raw = fs.readFileSync(AI_CONFIG_FILE, 'utf-8');
    assert.ok(raw.includes('sk-TESTKEY987654'));
    assert.ok(!AI_CONFIG_FILE.includes('bio-chimie-terminale'));
    const bundle = JSON.parse(fs.readFileSync('kb/knowledge.json', 'utf-8'));
    assert.ok(!JSON.stringify(bundle).includes('sk-TESTKEY987654'));
  });

  console.log('OK 6 AI assistant checks');
} finally {
  if (mock) await new Promise((r) => mock.close(r));
  if (hadFile) fs.writeFileSync(AI_CONFIG_FILE, original, 'utf-8');
  else { try { fs.unlinkSync(AI_CONFIG_FILE); } catch {} }
}
