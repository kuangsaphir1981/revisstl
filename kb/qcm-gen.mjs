// Générateur déterministe de QCM à partir de la base de connaissances.
// Partagé par kb/sync.py (via qcm-gen-cli.mjs), le serveur local et l'application Android.
// Aucune dépendance : ES module pur, utilisable dans le navigateur et dans Node.

export const DEFAULT_QCM_CONFIG = Object.freeze({
  perChapter: 3,      // Nombre cible de QCM par chapitre / module (1..12)
  maxTotal: 1200,     // Plafond global de QCM générés (20..2000)
  includeWeb: true,   // Inclure les chapitres Vive les SVT / PDF
  includePersonal: true, // Inclure les notes personnelles
  officialOnly: false,   // Limiter aux modules officiels STL
});

export function normalizeQcmConfig(raw = {}) {
  const num = (v, fallback, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  return {
    perChapter: num(raw.perChapter, DEFAULT_QCM_CONFIG.perChapter, 1, 12),
    maxTotal: num(raw.maxTotal, DEFAULT_QCM_CONFIG.maxTotal, 20, 2000),
    includeWeb: raw.includeWeb !== false,
    includePersonal: raw.includePersonal !== false,
    officialOnly: raw.officialOnly === true,
  };
}

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cleanAcademic = (s) => {
  const t = norm(s);
  if (!t || /https?:\/\/|www\.|pic\.twitter|[@#]|©|\btwitter\b|\bfacebook\b/i.test(t)) return '';
  return t.replace(/[ *·]+$/, '');
};
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
};
const rotate = (options, key) => {
  const shift = parseInt(hash(key).slice(0, 2), 16) % 4;
  return [...options.slice(shift), ...options.slice(0, shift)];
};

function chapterSelected(ch, cfg) {
  const id = String(ch.id || '');
  if (ch.track === 'personnel' || id.startsWith('perso-')) return cfg.includePersonal;
  if (cfg.officialOnly) return /^stl-[stl]\d+\.\d+$/.test(id);
  if (/^(web-|pdf-)/i.test(id) || ch.track === 'svt-web') return cfg.includeWeb;
  return true;
}

function chapTitle(ch) {
  return cleanAcademic(ch.title || '')
    || String(ch.id || 'Module').replace(/^(web|pdf)-/i, '').replace(/[-_]+/g, ' ').trim();
}

function levelLabel(ch) {
  const lv = ch?.level || (String(ch?.id || '').startsWith('6e-') ? '6e'
    : String(ch?.id || '').startsWith('2nde-') ? '2nde' : 'terminale-stl');
  return lv === '6e' ? '6e' : lv === '2nde' ? '2nde' : 'Terminale STL';
}

function extractNotions(ch, fiches) {
  const out = [];
  const seen = new Set();
  const definitions = [];
  const push = (text, ficheId) => {
    const t = cleanAcademic(text);
    if (!t || seen.has(t.toLowerCase())) return;
    seen.add(t.toLowerCase());
    out.push({ text: t, ficheId });
  };
  for (const f of fiches) {
    if (f.chapterId !== ch.id) continue;
    let title = cleanAcademic(String(f.title || '')
      .replace(/^[STLTP]\d+(?:\.\d+)?\s*[·.—–-]?\s*/i, '')
      .replace(/^\d+\s*[·.—–-]?\s*/, ''));
    if (title && title.length >= 6 && title.length <= 85) push(title, f.id);
    for (const rawPt of f.points || []) {
      const pt = cleanAcademic(rawPt);
      if (!pt) continue;
      if (/^[^:]{4,70}\s*:\s*.{25,}/.test(pt)) {
        const idx = pt.indexOf(':');
        const term = pt.slice(0, idx).trim();
        const def = pt.slice(idx + 1).trim();
        if (term.length >= 3 && term.length <= 70 && def.length <= 320) {
          definitions.push({ term, def, ficheId: f.id });
        }
      }
      if (pt.length >= 8 && pt.length <= 70 && !/[.?!;:]/.test(pt)) push(pt, f.id);
    }
  }
  return { notions: out.slice(0, 24), definitions: definitions.slice(0, 12) };
}

function pickDistractors(pool, correct, count, seedKey) {
  const low = correct.toLowerCase();
  const candidates = pool.filter((x) => {
    if (x === correct || x.length > 320) return false;
    const xl = x.toLowerCase();
    // Exclut tout chevauchement textuel qui rendrait la réponse ambiguë.
    return !low.includes(xl) && !xl.includes(low);
  });
  candidates.sort((a, b) => Math.abs(a.length - correct.length) - Math.abs(b.length - correct.length));
  const picked = [];
  const used = new Set([correct]);
  for (let i = 0; i < candidates.length && picked.length < count; i++) {
    const c = candidates[i];
    if (used.has(c)) continue;
    used.add(c);
    picked.push(c);
  }
  if (picked.length < count) return null;
  return rotate([correct, ...picked], seedKey);
}

export function generateAutoQuestions(kb, rawConfig = {}) {
  const cfg = normalizeQcmConfig(rawConfig);
  const chapters = (kb?.chapters || []).filter((c) => chapterSelected(c, cfg));
  const fiches = kb?.fiches || [];
  const cmap = new Map(chapters.map((c) => [c.id, c]));
  const sourceOf = (ch, ficheId) => {
    const f = ficheId ? fiches.find((x) => x.id === ficheId) : null;
    return f?.source || ch?.source || 'https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl';
  };

  const extracted = new Map();
  for (const ch of chapters) extracted.set(ch.id, extractNotions(ch, fiches));
  const allTitles = chapters.map(chapTitle).filter(Boolean);
  const allNotions = [...extracted.values()].flatMap((x) => x.notions.map((n) => n.text));
  const allTerms = [...extracted.values()].flatMap((x) => x.definitions.map((d) => d.term));

  const out = [];
  const seenIds = new Set();
  const seenPrompts = new Set();

  const add = (qid, chapterId, ficheId, prompt, options, answer, explanation, difficulty = 'moyen') => {
    const ch = cmap.get(chapterId);
    if (!ch || seenIds.has(qid) || seenPrompts.has(prompt.toLowerCase())) return false;
    const cleanOpts = options.map(norm);
    if (cleanOpts.length !== 4 || new Set(cleanOpts).size !== 4 || cleanOpts.some((o) => !o || o.length > 320)) return false;
    if (prompt.length < 12 || !explanation.includes('Source')) return false;
    seenIds.add(qid);
    seenPrompts.add(prompt.toLowerCase());
    out.push({
      id: qid, chapterId, ficheId: ficheId || null, difficulty,
      prompt: norm(prompt), options: cleanOpts, answer,
      explanation: norm(explanation), auto: true, origin: 'kb-auto',
    });
    return true;
  };

  const sameTrackTitles = (ch) => {
    const list = chapters.filter((x) => x.id !== ch.id && x.track === ch.track).map(chapTitle).filter(Boolean);
    return list.length >= 3 ? list : allTitles.filter((t) => t !== chapTitle(ch));
  };
  const sameTrackNotions = (ch) => {
    const list = chapters.filter((x) => x.id !== ch.id && x.track === ch.track)
      .flatMap((x) => (extracted.get(x.id)?.notions || []).map((n) => n.text));
    return list.length >= 3 ? list : allNotions;
  };

  // 多次轮询：第 r 轮给每个章节尝试生成第 r+1 题，保证各章节公平覆盖。
  // 每轮轮换 notion 与题型，使 perChapter 在知识库允许范围内真实生效。
  for (let r = 0; r < cfg.perChapter && out.length < cfg.maxTotal; r++) {
    for (const ch of chapters) {
      if (out.length >= cfg.maxTotal) break;
      const { notions, definitions } = extracted.get(ch.id) || { notions: [], definitions: [] };
      const title = chapTitle(ch);
      const level = levelLabel(ch);
      const unit = level === 'Terminale STL' ? 'module' : 'chapitre';
      const src = sourceOf(ch, notions[0]?.ficheId);
      const start = (r + (parseInt(hash(ch.id).slice(0, 2), 16) % 5)) % 5;
      const tried = new Set();

      for (let attempt = 0; attempt < 5 && out.length < cfg.maxTotal; attempt++) {
        const kind = (start + attempt) % 5;
        if (tried.has(kind)) continue;
        tried.add(kind);
        const n = notions.length ? notions[r % notions.length] : null;
        const seed = `${ch.id}|${r}|${kind}|${n?.text || ''}`;
        const before = out.length;

        if (kind === 0 && n) {
          // Notion → module officiel
          const opts = pickDistractors(sameTrackTitles(ch), title, 3, `${seed}|mod`);
          if (opts) add(`auto-mod-${hash(seed)}`, ch.id, n.ficheId,
            level === 'Terminale STL'
              ? `À quel module du programme Terminale STL appartient la notion « ${n.text} » ?`
              : `À quel chapitre du programme ${level} appartient la notion « ${n.text} » ?`,
            opts, opts.indexOf(title),
            level === 'Terminale STL'
              ? `« ${n.text} » relève du module ${title} — Source : ${src}`
              : `« ${n.text} » relève du chapitre ${title} — Source : ${src}`, 'facile');
        } else if (kind === 1 && n) {
          // Module → notion (les distractions viennent d'autres modules)
          const opts = pickDistractors(sameTrackNotions(ch), n.text, 3, `${seed}|rev`);
          if (opts) add(`auto-rev-${hash(seed)}`, ch.id, n.ficheId,
            `Quelle notion relève du ${unit} « ${title} » ?`,
            opts, opts.indexOf(n.text),
            `Le ${unit} ${title} couvre notamment « ${n.text} » — Source : ${src}`, 'facile');
        } else if (kind === 2 && definitions.length >= 1) {
          // Définition → terme
          const d = definitions[r % definitions.length];
          const opts = pickDistractors(allTerms, d.term, 3, `${seed}|def`);
          if (opts) add(`auto-def-${hash(seed)}`, ch.id, d.ficheId,
            `Quel terme correspond à la définition : « ${d.def} » ?`,
            opts, opts.indexOf(d.term),
            `« ${d.def} » définit ${d.term} dans le ${unit} ${title} — Source : ${src}`, 'moyen');
        } else if (kind === 3 && n) {
          // Association module ↔ notion (autre formulation)
          const opts = pickDistractors(sameTrackNotions(ch), n.text, 3, `${seed}|aff`);
          if (opts) add(`auto-aff-${hash(seed)}`, ch.id, n.ficheId,
            `Parmi ces affirmations, laquelle est associée au ${unit} « ${title} » ?`,
            opts, opts.indexOf(n.text),
            `« ${n.text} » est une notion du ${unit} ${title} — Source : ${src}`, 'moyen');
        } else if (kind === 4) {
          // Notes personnelles → QCM ; repli sur une question de rappel de notion
          const pts = (ch.track === 'personnel'
            ? fiches.filter((f) => f.chapterId === ch.id).flatMap((f) => f.points || [])
            : []).map(norm).filter((p) => p.length >= 35 && p.length <= 240 && !/https?:\/\/|www\.|[@#]/.test(p));
          if (pts.length) {
            const pt = pts[r % pts.length];
            const opts = pickDistractors(allNotions, pt, 3, `${seed}|perso`);
            if (opts) add(`auto-perso-${hash(seed)}`, ch.id, null,
              `D’après ma note « ${title.slice(0, 70)} », quelle affirmation est exacte ?`,
              opts, opts.indexOf(pt),
              `Note personnelle : ${pt} — Source : note personnelle`, 'moyen');
          } else if (n) {
            const opts = pickDistractors(sameTrackNotions(ch), n.text, 3, `${seed}|fb`);
            if (opts) add(`auto-fb-${hash(seed)}`, ch.id, n.ficheId,
              `Quelle notion est en lien avec « ${title} » ?`,
              opts, opts.indexOf(n.text),
              `« ${n.text} » est en lien avec ${title} — Source : ${src}`, 'facile');
          }
        }
        if (out.length > before) break; // une seule question par chapitre et par round
      }
    }
  }
  return out;
}
