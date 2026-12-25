// Serveur d'assistance IA local/API pour RévisFamille (P3).
// La clé API reste exclusivement dans ~/.revisfamille/config.json sur cet appareil :
// elle n'est jamais renvoyée au navigateur, ni incluse dans l'export ni dans le bundle Android.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const AI_CONFIG_DIR = path.join(os.homedir(), '.revisfamille');
export const AI_CONFIG_FILE = path.join(AI_CONFIG_DIR, 'config.json');

export const AI_PRESETS = {
  local: { label: 'Modèle local sur cet ordinateur (Ollama)', baseURL: 'http://127.0.0.1:11434/v1', model: '', example: 'llama3.2, qwen2.5', hint: 'Port habituel d’Ollama : 11434 — laissez ce champ tel quel si vous utilisez Ollama.' },
  ollama: { label: 'Ollama', baseURL: 'http://127.0.0.1:11434/v1', model: '', example: 'llama3.2, qwen2.5', hint: 'Port habituel d’Ollama : 11434 — aucun compte ni clé API nécessaire.' },
  lmstudio: { label: 'LM Studio', baseURL: 'http://127.0.0.1:1234/v1', model: '', example: 'qwen2.5-7b-instruct', hint: 'Port habituel de LM Studio : 1234 — démarrez le serveur local dans LM Studio.' },
  openai: { label: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', example: 'gpt-4o-mini', hint: 'Une clé API OpenAI est nécessaire.' },
  deepseek: { label: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat', example: 'deepseek-chat', hint: 'Une clé API DeepSeek est nécessaire.' },
  openrouter: { label: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', example: 'openai/gpt-4o-mini', hint: 'Une clé API OpenRouter est nécessaire.' },
  custom: { label: 'Personnalisé (OpenAI-compatible)', baseURL: '', model: '', example: 'Nom indiqué par votre fournisseur', hint: 'Saisissez l’adresse et le nom du modèle fournis par votre service.' },
};

export const AI_TASKS = {
  mistake: 'Explication ciblée d’une erreur de QCM',
  chapter: 'Question sur un chapitre du programme',
  variant: 'Variante de QCM pour s’entraîner',
  writing: 'Correction d’expression écrite ou orale',
  plan: 'Plan de révision personnalisé',
  free: 'Question libre',
};

const DEFAULTS = {
  provider: 'local',
  baseURL: 'http://127.0.0.1:11434/v1',
  model: '',
  apiKey: '',
  temperature: 0.3,
  timeoutMs: 45000,
};

const isLoopback = (host) => host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
const isPrivateIPv4 = (host) => /^(10\.|192\.168\.|169\.254\.|0\.|127\.)/.test(host)
  || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host);

export function validateBaseURL(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); }
  catch { throw new Error('Adresse du serveur invalide (ex. : http://127.0.0.1:11434/v1).'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Seules les adresses http:// et https:// sont acceptées.');
  if (u.username || u.password || u.search || u.hash) throw new Error('L’adresse ne doit contenir ni identifiant ni paramètres.');
  const host = u.hostname.toLowerCase();
  if (!isLoopback(host)) {
    if (u.protocol !== 'https:') throw new Error('Une adresse distante doit utiliser https://.');
    if (isPrivateIPv4(host) || /\.(local|internal|lan)$/.test(host)) {
      throw new Error('Les adresses privées du réseau local sont refusées.');
    }
  }
  return u.toString().replace(/\/+$/, '');
}

export function readAIConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(AI_CONFIG_FILE, 'utf-8')); } catch {}
  const envKey = process.env.REVISFAMILLE_AI_KEY || '';
  return {
    provider: typeof saved.provider === 'string' ? saved.provider : DEFAULTS.provider,
    baseURL: typeof saved.baseURL === 'string' && saved.baseURL ? saved.baseURL : DEFAULTS.baseURL,
    model: typeof saved.model === 'string' ? saved.model : DEFAULTS.model,
    apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : envKey,
    temperature: Number.isFinite(Number(saved.temperature)) ? Math.max(0, Math.min(1.5, Number(saved.temperature))) : DEFAULTS.temperature,
    timeoutMs: Number.isFinite(Number(saved.timeoutMs)) ? Math.max(5000, Math.min(120000, Math.round(Number(saved.timeoutMs)))) : DEFAULTS.timeoutMs,
  };
}

export function publicAIConfig(cfg = readAIConfig()) {
  const key = cfg.apiKey || '';
  const masked = key ? `${key.slice(0, 3)}••••${key.slice(-2)}` : '';
  let valid = true;
  try { validateBaseURL(cfg.baseURL); } catch { valid = false; }
  const loopback = (() => { try { return isLoopback(new URL(cfg.baseURL).hostname.toLowerCase()); } catch { return false; } })();
  const ready = valid && !!String(cfg.model || '').trim() && (!!key || loopback);
  return {
    provider: cfg.provider,
    baseURL: cfg.baseURL,
    model: cfg.model,
    temperature: cfg.temperature,
    timeoutMs: cfg.timeoutMs,
    hasKey: !!key,
    keyMask: masked,
    localEndpoint: loopback,
    ready,
    presets: AI_PRESETS,
    tasks: AI_TASKS,
    configPath: '~/.revisfamille/config.json',
    envKey: !!process.env.REVISFAMILLE_AI_KEY,
  };
}

export function saveAIConfig(raw = {}) {
  const prev = readAIConfig();
  const baseURL = raw.baseURL !== undefined ? validateBaseURL(raw.baseURL) : validateBaseURL(prev.baseURL);
  const model = String(raw.model !== undefined ? raw.model : prev.model).trim().slice(0, 160);
  const provider = String(raw.provider !== undefined ? raw.provider : prev.provider).trim().slice(0, 32) || 'custom';
  const apiKey = raw.apiKey === undefined ? prev.apiKey : String(raw.apiKey || '').trim().slice(0, 400);
  const temperature = raw.temperature !== undefined
    ? Math.max(0, Math.min(1.5, Number(raw.temperature) || 0))
    : prev.temperature;
  const timeoutMs = raw.timeoutMs !== undefined
    ? Math.max(5000, Math.min(120000, Math.round(Number(raw.timeoutMs) || 45000)))
    : prev.timeoutMs;
  const cfg = { provider, baseURL, model, apiKey, temperature, timeoutMs };
  fs.mkdirSync(AI_CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(AI_CONFIG_FILE, JSON.stringify(cfg, null, 2), { encoding: 'utf-8', mode: 0o600 });
  try { fs.chmodSync(AI_CONFIG_FILE, 0o600); } catch {}
  return publicAIConfig(cfg);
}

export function systemPromptFor(task, ctx = {}) {
  const level = String(ctx.level || 'terminale-stl');
  const levelLabel = String(ctx.levelLabel || level);
  const tone = level === '6e'
    ? 'Élève de 6e : phrases courtes, mots simples, une seule idée par phrase, jamais de jargon.'
    : level === '2nde'
      ? 'Élève de Seconde : explications claires et progressives, vocabulaire scolaire précis.'
      : 'Élève de Terminale STL : rigueur scientifique, vocabulaire exact du programme Biochimie-biologie-biotechnologies.';
  const facts = [
    ctx.chapterTitle ? `Chapitre : ${ctx.chapterTitle}` : '',
    ctx.subjectLabel ? `Discipline : ${ctx.subjectLabel}` : '',
    ctx.notes ? `Notions officielles de la base locale :\n${ctx.notes}` : '',
    ctx.sourceUrl ? `Source officielle : ${ctx.sourceUrl}` : '',
  ].filter(Boolean).join('\n');
  const instructions = {
    mistake: 'Explique précisément pourquoi la réponse choisie est fausse et pourquoi la bonne réponse est juste, en 3 étapes courtes, puis donne une phrase « À retenir ».',
    chapter: 'Réponds à la question en t’appuyant uniquement sur les notions fournies, avec un exemple concret adapté au niveau, puis une phrase « À retenir ».',
    variant: 'Propose UNE nouvelle question de QCM inédite à 4 options (A/B/C/D), indique la bonne lettre et donne une explication courte. Ne reprends pas une question existante.',
    writing: 'Corrige le texte de l’élève : 1) version corrigée, 2) 2 à 3 points précis sur la grammaire ou le vocabulaire, 3) une version améliorée adaptée au niveau.',
    plan: 'Propose un plan de révision court (3 créneaux maximum) priorisant les erreurs ouvertes et les chapitres faibles, avec une action concrète par créneau.',
    free: 'Réponds de façon concise et pédagogique en t’appuyant sur les notions fournies.',
  }[task] || instructionsFor('free');
  return [
    `Tu es un tuteur pédagogique francophone de RévisFamille pour le niveau ${levelLabel}.`,
    tone,
    'Règles absolues : répondre en français ; ne jamais inventer de notion ni de source absente du contexte ; si l’information manque, le dire explicitement et proposer de consulter la source officielle ; rester sous 180 mots ; pas de tableau Markdown.',
    instructions,
    facts ? `Contexte vérifié :\n${facts}` : '',
  ].filter(Boolean).join('\n\n');
}

function instructionsFor(task) { return AI_TASKS[task] || 'Réponds en français de façon concise.'; }

function friendlyError(status, body) {
  const msg = String(body?.error?.message || body?.message || '').slice(0, 240);
  if (status === 401 || status === 403) return 'Clé API refusée : vérifiez la clé dans « ⚙️ Assistant IA ».';
  if (status === 404) return 'Modèle introuvable sur ce serveur : vérifiez le nom du modèle.';
  if (status === 429) return 'Limite de requêtes atteinte : réessayez dans quelques instants.';
  if (status >= 500) return `Le serveur du modèle ne répond pas correctement (${status}).${msg ? ' ' + msg : ''}`;
  return `Erreur du modèle (${status}).${msg ? ' ' + msg : ''}`;
}

export async function callModel(cfg, messages, { maxTokens = 700 } = {}) {
  const baseURL = validateBaseURL(cfg.baseURL);
  const model = String(cfg.model || '').trim();
  if (!model) throw new Error('Choisissez un modèle dans « ⚙️ Assistant IA ».');
  const key = String(cfg.apiKey || '').trim();
  const loopback = isLoopback(new URL(baseURL).hostname.toLowerCase());
  if (!key && !loopback) throw new Error('Ajoutez une clé API dans « ⚙️ Assistant IA ».');
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs || 45000);
  let res;
  try {
    res = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST', headers,
      body: JSON.stringify({ model, messages, temperature: cfg.temperature ?? 0.3, max_tokens: maxTokens, stream: false }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('Le modèle a mis trop de temps à répondre. Vérifiez qu’il est démarré.');
    const port = (() => { try { return new URL(baseURL).port; } catch { return ''; } })();
    throw new Error(port
      ? `Connexion impossible au modèle sur le port ${port}. Vérifiez que le programme local est bien lancé et que l’adresse est correcte.`
      : 'Connexion impossible au modèle : vérifiez l’adresse du serveur et votre connexion internet.');
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendlyError(res.status, data));
  const content = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text;
  const text = Array.isArray(content) ? content.map((x) => x?.text || '').join('') : String(content || '').trim();
  if (!text) throw new Error('Le modèle a renvoyé une réponse vide.');
  return { text, model: data.model || model, latencyMs: Date.now() - started };
}

export async function handleAIRequest(pathname, method, body, res, send) {
  if (pathname === '/api/ai/config' && method === 'GET') {
    return send(res, 200, publicAIConfig());
  }
  if (pathname === '/api/ai/config' && method === 'POST') {
    return send(res, 200, saveAIConfig(body));
  }
  if (pathname === '/api/ai/test' && method === 'POST') {
    const base = readAIConfig();
    const cfg = {
      ...base,
      ...(body.baseURL !== undefined ? { baseURL: validateBaseURL(body.baseURL) } : {}),
      ...(body.model !== undefined ? { model: String(body.model).trim() } : {}),
      ...(body.apiKey !== undefined ? { apiKey: String(body.apiKey || '').trim() } : {}),
      timeoutMs: body.timeoutMs ? Math.max(5000, Math.min(60000, Number(body.timeoutMs) || 20000)) : 20000,
    };
    const out = await callModel(cfg, [
      { role: 'system', content: 'Réponds en français, en 5 mots maximum, sans ponctuation.' },
      { role: 'user', content: 'Confirme que la connexion fonctionne.' },
    ], { maxTokens: 24 });
    return send(res, 200, { ok: true, latencyMs: out.latencyMs, model: out.model, reply: out.text });
  }
  if (pathname === '/api/ai/chat' && method === 'POST') {
    const task = String(body.task || 'free');
    if (!AI_TASKS[task]) return send(res, 400, { error: 'Tâche inconnue.', code: 'bad-task' });
    const cfg = readAIConfig();
    if (!publicAIConfig(cfg).ready) {
      return send(res, 409, { error: 'Assistant IA non configuré : activez un modèle local ou ajoutez une clé API.', code: 'not-configured' });
    }
    const question = String(body.question || '').trim().slice(0, 2000);
    if (!question) return send(res, 400, { error: 'Écrivez votre question.', code: 'empty-question' });
    const ctx = body.context && typeof body.context === 'object' ? body.context : {};
    ctx.notes = String(ctx.notes || '').slice(0, 3000);
    ctx.sourceUrl = /^https?:\/\//i.test(String(ctx.sourceUrl || '')) ? String(ctx.sourceUrl).slice(0, 500) : '';
    const messages = [
      { role: 'system', content: systemPromptFor(task, ctx) },
      ...(Array.isArray(body.history) ? body.history.slice(-6)
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) })) : []),
      { role: 'user', content: question },
    ];
    const out = await callModel(cfg, messages, { maxTokens: task === 'variant' ? 550 : 700 });
    return send(res, 200, { ok: true, mode: 'ai', task, provider: cfg.provider, model: out.model, latencyMs: out.latencyMs, text: out.text });
  }
  return false;
}
