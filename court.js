// Le Procès de la Biochimie — pure courtroom game rules (Game-Anything courtroom-reaction adapted to Terminale STL).
// No DOM, no side effects: buildCases() and judgeCase() are deterministic for a given seed.

export const GROUNDS = [
  { id: 'definition', label: 'Définition inexacte', hint: 'La notion est confondue avec une autre.' },
  { id: 'mecanisme', label: 'Erreur de mécanisme', hint: 'La causalité, le sens ou l’ordre est faux.' },
  { id: 'valeur', label: 'Valeur ou condition fausse', hint: 'Chiffre, unité, signe, seuil ou condition omise.' },
  { id: 'methode', label: 'Méthode invalide', hint: 'Technique, appareil, réactif ou mesure inadapté.' },
];

export const PACES = {
  libre: { label: 'Libre · sans chrono', seconds: 0 },
  standard: { label: 'Standard · 25 s', seconds: 25 },
  live: { label: 'Live wire · 12 s', seconds: 12 },
};

export const COURT = {
  startJury: 20,
  gain: 12,
  loss: 8,
  target: 60,
  warnings: 3,
  caseCount: 8,
};

export function mulberry32(seed) {
  let a = Number(seed) >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, rand) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function trackOfQuestion(q, chapter) {
  if (chapter?.track) return chapter.track;
  if (/^stl-s/i.test(q.chapterId)) return 'stl-S';
  if (/^stl-t/i.test(q.chapterId)) return 'stl-T';
  if (/^stl-l/i.test(q.chapterId)) return 'stl-L';
  if (/^stl-p1/i.test(q.chapterId)) return 'stl-P1';
  return 'tronc-commun';
}

export function groundForQuestion(q, chapter) {
  const text = `${q.prompt} ${q.options[q.answer]}`;
  const track = trackOfQuestion(q, chapter);
  if (track === 'stl-T' || track === 'stl-L'
    || /(PCR|électrophor|chromatograph|colorim|dosage|dilution|pipette|culture|milieu|prélèv|étalon|mesure|Gram|UFC|Biuret|Benedict)/i.test(text)) {
    return 'methode';
  }
  if (/(ΔrG|ΔE|Km|Vmax|kJ|mol|nm|mL|°C|pH|\b\d+\b|supérieur|inférieur|augmente|diminue|concentration|seuil|poids moléculaire)/i.test(text)) {
    return 'valeur';
  }
  if (/(comment|pourquoi|sens|mécanisme|rôle|étape|réaction|cataly|régénère|inhib|activ|transf|synth|hydroly|oxyd|rédu|entraîne|permet)/i.test(text)) {
    return 'mecanisme';
  }
  return 'definition';
}

function tokens(text) {
  return String(text || '').toLowerCase().split(/[^a-zà-ÿ0-9]+/).filter((w) => w.length > 3);
}

export function evidenceFor(q, chapters, fiches) {
  const chapter = chapters.find((c) => c.id === q.chapterId);
  const relatedChapters = chapters.filter((c) => c.id === q.chapterId || c.id.startsWith(q.chapterId + '.'));
  const related = fiches.filter((f) => f.chapterId === q.chapterId || f.chapterId.startsWith(q.chapterId + '.'));
  const qt = new Set(tokens(q.prompt + ' ' + q.options[q.answer]));
  const ranked = related.map((f) => {
    const ft = tokens(`${f.title} ${f.summary || ''} ${(f.points || []).join(' ')}`);
    return { fiche: f, score: ft.reduce((acc, w) => acc + (qt.has(w) ? 1 : 0), 0) };
  }).sort((a, b) => b.score - a.score);

  if (ranked.length) {
    const best = ranked[0].fiche;
    const lines = (best.points || []).filter(Boolean);
    const excerpt = best.summary && best.summary.length > 35
      ? best.summary
      : lines.slice(0, 3).join(' · ');
    const extras = ranked.slice(1, 3)
      .map(({ fiche }) => `${fiche.title} : ${fiche.summary || (fiche.points || []).slice(0, 2).join(' · ')}`)
      .filter((s) => s.length > 22);
    const text = ([`${best.title} : ${excerpt || best.summary || ''}`, ...extras]
      .filter((s) => s.length > 22).join(' · ')).slice(0, 460);
    return {
      title: relatedChapters[0]?.title || best.title,
      text: text || relatedChapters[0]?.title || 'Programme officiel Terminale STL',
      source: best.source || chapter?.source || relatedChapters[0]?.source || 'https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl',
      sourceTitle: best.sourceTitle || relatedChapters[0]?.subtitle || 'Programme officiel',
      origin: best.origin || 'eduscol',
      ficheId: best.id,
    };
  }
  return {
    title: chapter?.title || q.chapterId,
    text: relatedChapters.map((c) => c.title).slice(0, 3).join(' · ') || chapter?.subtitle || 'Programme officiel Terminale STL · Biochimie-biologie-biotechnologies',
    source: chapter?.source || relatedChapters[0]?.source || 'https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl',
    sourceTitle: 'Programme officiel Terminale STL',
    origin: 'eduscol',
    ficheId: null,
  };
}

export function buildCases(questions, chapters, fiches, { seed = 1, track = 'all', limit = COURT.caseCount } = {}) {
  const rand = mulberry32(seed);
  const byId = new Map(chapters.map((c) => [c.id, c]));
  let pool = questions.filter((q) => q.options && q.options.length >= 3
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
  if (track !== 'all') pool = pool.filter((q) => trackOfQuestion(q, byId.get(q.chapterId)) === track);
  pool = shuffled(pool, rand).slice(0, Math.max(1, limit));

  const cases = pool.map((q, i) => {
    const chapter = byId.get(q.chapterId);
    const distractors = q.options.map((_, idx) => idx).filter((idx) => idx !== q.answer);
    const falseAssertion = rand() < 0.6;
    const assertedIndex = falseAssertion
      ? distractors[Math.floor(rand() * distractors.length)]
      : q.answer;
    const wrongChoice = distractors[Math.floor(rand() * distractors.length)];
    return {
      id: `case-${seed}-${q.id}`,
      no: i + 1,
      question: q,
      assertedIndex,
      isFalse: assertedIndex !== q.answer,
      wrongChoice,
      groundId: groundForQuestion(q, chapter),
      evidence: evidenceFor(q, chapters, fiches),
    };
  });

  // Guarantee a playable mix of valid and flawed depositions in every dossier.
  if (cases.length >= 4) {
    if (!cases.some((c) => c.isFalse)) {
      const c = cases[0];
      c.assertedIndex = c.wrongChoice;
      c.isFalse = true;
    }
    if (!cases.some((c) => !c.isFalse)) {
      const c = cases[cases.length - 1];
      c.assertedIndex = c.question.answer;
      c.isFalse = false;
    }
  }
  return cases;
}

export function judgeCase(c, decision) {
  const q = c.question;
  const type = decision?.type || 'timeout';
  let correct = false;
  let chosenIndex = c.isFalse ? c.assertedIndex : c.wrongChoice;
  let reason = '';

  if (type === 'confirm') {
    correct = !c.isFalse;
    if (correct) {
      chosenIndex = q.answer;
      reason = 'Déposition conforme à la pièce à conviction : le dossier est validé.';
    } else {
      reason = `Objection manquée : la déposition contestait « ${q.options[q.answer]} ».`;
    }
  } else if (type === 'object') {
    if (!c.isFalse) {
      correct = false;
      reason = `Objection infondée : la déposition était exacte (« ${q.options[q.answer]} »).`;
    } else if (decision.groundId === c.groundId) {
      correct = true;
      chosenIndex = q.answer;
      reason = `Objection retenue pour « ${GROUNDS.find((g) => g.id === c.groundId)?.label || c.groundId} ».`;
    } else {
      correct = false;
      reason = `Mauvais motif : il fallait invoquer « ${GROUNDS.find((g) => g.id === c.groundId)?.label || c.groundId} ».`;
    }
  } else {
    reason = 'Temps écoulé : aucune décision rendue avant la clôture de l’audience.';
  }

  return {
    correct,
    chosenIndex,
    reason,
    goodGround: c.groundId,
    verdict: type === 'confirm' ? 'Dossier validé' : type === 'object' ? 'Objection !' : 'Décision tardive',
  };
}

export function courtProgress(cases, decisions) {
  let jury = COURT.startJury;
  let warnings = COURT.warnings;
  let streak = 0;
  let bestStreak = 0;
  let done = 0;
  let correct = 0;
  for (const d of decisions) {
    if (!d) continue;
    done += 1;
    if (d.correct) {
      correct += 1;
      jury = Math.min(100, jury + COURT.gain);
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    } else {
      jury = Math.max(0, jury - COURT.loss);
      warnings = Math.max(0, warnings - 1);
      streak = 0;
    }
  }
  const finished = done >= cases.length || warnings === 0;
  const won = finished && jury >= COURT.target && warnings > 0;
  return { jury, warnings, streak, bestStreak, done, correct, total: cases.length, finished, won };
}
