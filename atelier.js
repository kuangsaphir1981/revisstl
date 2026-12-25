/* RévisFamille · 科学工坊主逻辑
 * 参照 Game-Anything《一个原子都不浪费》：配平 → 投料 → 点火 → 精准交付。
 * 覆盖 README_zh.md 的 🧬 生命科学与医学 / 🧪 化学与材料科学 两大学科，
 * 错题自动关联 RévisFamille 知识库章节与法语 YouTube 讲解。
 */
(function () {
  'use strict';
  const DATA = window.ATELIER_DATA;
  const STORE_KEY = 'revisstl.atelier.v1';
  const ROUNDS = 6;
  const RENT = 52;
  const MAX_LIVES = 3;

  const UI = {
    zh: {
      title: '一个原子都不浪费',
      subtitle: '配平方程式，按比例投料，刚好做够订单。',
      order: '订单',
      coins: '金币',
      rent: '要交房租',
      pour: '倒入',
      ignite: '点火',
      stoke: '添火',
      reset: '重来',
      balanced: '✓ 配平正确',
      unbalanced: '配平未完成',
      newOrder: '新订单！先点方程中的圆形数字配平，再倒原料，最后点火。',
      productHint: '产物不能手动添加：先点上方圆形数字把方程式配平，投料点火后会自动生成。',
      balanceTip: '先点上方圆形数字配平方程式，再投料点火。',
      perfect: '完美交付！一个原子都不浪费。',
      leftover: '产物够了，但有多余原料浪费了。',
      short: '产物不足，订单没交上。',
      excess: '产物过量，多做的也算浪费。',
      wrongBalance: '方程式还没配平，原子不守恒！',
      rentPaid: '房租交清！本关通关。',
      bankrupt: '三次失误，本轮结束。看看讲解再试一次吧。',
      next: '下一单 →',
      retry: '调整后重试',
      again: '再来一局',
      close: '关闭',
      videos: '法语讲解视频（RévisFamille 知识库）',
      searchVideo: 'YouTube 检索讲解',
      letItBurn: '添了一把火，炉温回到 100%。',
      detail: '反应解析',
      level: '关卡',
      doneCount: '已通关',
      hint: '提示',
    },
    fr: {
      title: 'Pas un atome de perdu',
      subtitle: 'Équilibre, dose, allume : livre exactement la commande.',
      order: 'Commande',
      coins: 'pièces',
      rent: 'Loyer à payer',
      pour: 'Verser',
      ignite: 'Allumer',
      stoke: 'Raviver',
      reset: 'Recommencer',
      balanced: '✓ Équation équilibrée',
      unbalanced: 'Équation non équilibrée',
      newOrder: 'Nouvelle commande ! Clique sur les nombres ronds pour équilibrer, verse les réactifs, puis allume.',
      productHint: 'Les produits ne se versent pas : équilibre d’abord les nombres ronds de l’équation, puis allume pour les obtenir.',
      balanceTip: 'Clique d’abord sur les nombres ronds pour équilibrer l’équation.',
      perfect: 'Livraison parfaite ! Pas un atome de perdu.',
      leftover: 'Quantité atteinte, mais des réactifs ont été gaspillés.',
      short: 'Production insuffisante : la commande échoue.',
      excess: 'Surproduction : le surplus est du gaspillage.',
      wrongBalance: 'L’équation n’est pas équilibrée : les atomes ne sont pas conservés !',
      rentPaid: 'Loyer payé ! Niveau terminé.',
      bankrupt: 'Trois erreurs : partie terminée. Relis l’explication et réessaie.',
      next: 'Commande suivante →',
      retry: 'Réessayer',
      again: 'Rejouer',
      close: 'Fermer',
      videos: 'Vidéos de remédiation (base RévisFamille)',
      searchVideo: 'Rechercher sur YouTube',
      letItBurn: 'Le feu repart à 100 %.',
      detail: 'Explication',
      level: 'Niveau',
      doneCount: 'Terminés',
      hint: 'Indice',
    },
  };

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => UI[state.lang] || UI.fr;
  const txt = (obj) => (obj && (obj[state.lang] || obj.fr || obj.zh)) || '';
  const sep = () => (state.lang === 'fr' ? ' :' : '：');

  function loadState() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch {}
    return {
      // RévisFamille s'adresse à des élèves de Terminale STL : le français est la langue par défaut.
      lang: saved.lang === 'zh' ? 'zh' : 'fr',
      disc: saved.disc === 'chimie' ? 'chimie' : 'bio',
      orderId: saved.orderId || null,
      completed: saved.completed && typeof saved.completed === 'object' ? saved.completed : {},
      history: Array.isArray(saved.history) ? saved.history.slice(0, 5) : [],
      sound: saved.sound !== false,
      coins: 0, rent: RENT, lives: MAX_LIVES, round: 1,
      coeffs: [], input: [], target: 2, heat: 100, finished: false,
      videos: { chapters: {} },
    };
  }
  const state = loadState();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        lang: state.lang, disc: state.disc, orderId: state.orderId,
        completed: state.completed, history: state.history, sound: state.sound,
      }));
    } catch {}
  }

  function currentOrder() {
    let o = DATA.orders.find((x) => x.id === state.orderId);
    if (!o) { o = DATA.orders.find((x) => x.discipline === state.disc) || DATA.orders[0]; state.orderId = o.id; }
    return o;
  }
  const termCount = (o) => o.left.length + o.right.length;

  function targetFor(o, round) {
    const seed = o.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    // 目标量必须是主产物系数的整数倍，确保所有关卡都能用整 mol 精准投料
    const step = o.balanced[o.left.length] || 1;
    return step * (1 + ((seed + round) % 3));
  }
  function rewardFor(target) { return 10 + target * 2; }
  function balancedOk(o, c) {
    if (!c || c.length !== termCount(o) || c.some((n) => !Number.isInteger(n) || n < 1 || n > 9)) return false;
    const b = o.balanced;
    for (let i = 1; i < b.length; i++) if (c[i] * b[0] !== b[i] * c[0]) return false;
    return true;
  }
  function coeffsOf(o) { return o.balanced.slice(); }

  /* ---------- Web Audio 简易音效 ---------- */
  let audioCtx = null;
  function beep(kind) {
    if (!state.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const t = audioCtx.currentTime;
      const freq = { pour: 420, ignite: 180, ok: 680, bad: 220, stoke: 320 }[kind] || 440;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = kind === 'bad' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(kind === 'ok' ? freq * 1.5 : freq * .65, t + .16);
      gain.gain.setValueAtTime(.08, t);
      gain.gain.exponentialRampToValueAtTime(.001, t + .22);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + .24);
    } catch {}
  }

  /* ---------- 视频推送 ---------- */
  async function loadVideos() {
    try {
      const r = await fetch('kb/videos.json');
      if (r.ok) state.videos = await r.json();
    } catch {}
    if (window.__REVISSTL_BUILTIN_VIDEOS__ && !state.videos.chapters) state.videos = window.__REVISSTL_BUILTIN_VIDEOS__;
  }
  function videosFor(o) {
    const key = o.videoKey || o.chapterId;
    const list = (state.videos && state.videos.chapters && state.videos.chapters[key]) || [];
    const seen = new Set();
    return list.filter((v) => v && v.id && !seen.has(v.id) && seen.add(v.id)).slice(0, 2);
  }

  /* ---------- 渲染 ---------- */
  function renderDisciplines() {
    const el = $('#disc-tabs');
    el.innerHTML = DATA.disciplines.map((d) => {
      const list = DATA.orders.filter((o) => o.discipline === d.id);
      const done = list.filter((o) => state.completed[o.id]).length;
      return `<button type="button" class="disc-tab ${d.id === state.disc ? 'active' : ''}" data-disc="${d.id}">
        <span aria-hidden="true">${d.icon}</span><span>${state.lang === 'fr' ? d.fr : d.name}</span>
        <small>${done}/${list.length}</small></button>`;
    }).join('');
    const d = DATA.disciplines.find((x) => x.id === state.disc) || DATA.disciplines[0];
    $('#disc-progress').textContent = state.lang === 'fr' ? d.descFr : d.desc;
    document.documentElement.lang = state.lang === 'fr' ? 'fr' : 'zh-CN';
    document.title = state.lang === 'fr'
      ? 'RévisFamille · Atelier scientifique | Pas un atome de perdu'
      : 'RévisFamille · 科学工坊 | 一个原子都不浪费';
    $('#btn-lang').textContent = state.lang === 'fr' ? '中文' : 'FR';
  }

  function renderLevels() {
    const list = DATA.orders.filter((o) => o.discipline === state.disc);
    $('#level-strip').innerHTML = list.map((o) =>
      `<button type="button" class="level-chip ${o.id === state.orderId ? 'active' : ''} ${state.completed[o.id] ? 'done' : ''}" data-order="${o.id}">${esc(txt(o.title))}</button>`
    ).join('');
  }

  function renderHud() {
    const o = currentOrder();
    const u = L();
    $('#hud-game-title').textContent = u.title;
    $('#hud-game-sub').textContent = u.subtitle;
    $('#hud-order').innerHTML = `<div class="order-line">${u.order} ${state.round}/${ROUNDS} · ${esc(txt(o.client).replace('{n}', state.target))}</div>
      <div class="order-tag">${esc(txt(o.title))} · ${esc(txt(o.tag))}</div>`;
    const dots = Array.from({ length: MAX_LIVES }, (_, i) =>
      `<span class="rent-dot ${i < state.lives ? '' : 'lost'}"></span>`).join('');
    $('#hud-meta').innerHTML = `<div class="meta-row">
        <span class="meta-item">🪙 ${state.coins} ${u.coins}</span>
        <span class="meta-item">${u.rent} ${RENT}</span>
        <span class="rent-dots" aria-label="vies">${dots}</span>
      </div>
      <div class="meta-btns">
        <button type="button" class="meta-btn" id="btn-meta-lang">${state.lang === 'fr' ? '中文' : 'FR'}</button>
        <button type="button" class="meta-btn" id="btn-meta-sound">${state.sound ? '🔊' : '🔇'}</button>
      </div>`;
    const metaLang = $('#btn-meta-lang');
    if (metaLang) metaLang.onclick = toggleLang;
    const metaSound = $('#btn-meta-sound');
    if (metaSound) metaSound.onclick = toggleSound;
  }

  function renderEquation() {
    const o = currentOrder();
    const ok = balancedOk(o, state.coeffs);
    const terms = [];
    o.left.forEach((t, i) => {
      if (i) terms.push('<span class="eq-op">+</span>');
      terms.push(`<span class="eq-term"><button type="button" class="coeff-btn ${ok ? 'good' : 'hint'}" data-coeff="${i}" title="${state.lang === 'fr' ? 'Cliquer : +1, Maj+clic : -1' : '点击 +1，Shift+点击 −1'}">${state.coeffs[i]}</button><span class="eq-sym">${esc(t.sym)}</span></span>`);
    });
    terms.push('<span class="eq-op">→</span>');
    o.right.forEach((t, j) => {
      const i = o.left.length + j;
      if (j) terms.push('<span class="eq-op">+</span>');
      terms.push(`<span class="eq-term"><button type="button" class="coeff-btn ${ok ? 'good' : 'hint'}" data-coeff="${i}">${state.coeffs[i]}</button><span class="eq-sym">${esc(t.sym)}</span></span>`);
    });
    terms.push(`<span class="eq-status ${ok ? 'ok' : 'no'}">${ok ? L().balanced : L().unbalanced}</span>`);
    $('#equation-bar').innerHTML = terms.join('');
  }

  function renderScales() {
    const o = currentOrder();
    const left = o.left.map((t, i) => state.input[i] > 0 ? `<span class="scale-pill">${state.input[i]} ${esc(t.sym)}</span>` : '').join('');
    const right = o.right.map((t, j) => `<span class="scale-pill">${state.coeffs[o.left.length + j]} ${esc(t.sym)}</span>`).join('');
    $('#scale-left').innerHTML = left || '<span class="scale-pill">0</span>';
    $('#scale-right').innerHTML = right;
    const loaded = state.input.reduce((a, b) => a + b, 0);
    $('#flask-caption').textContent = `${Math.min(100, 20 + loaded * 18)}%`;
    const liquid = $('#flask-liquid');
    if (liquid) {
      const y = Math.max(188, 236 - loaded * 10);
      liquid.setAttribute('d', `M436 ${y} Q468 ${y - 8} 500 ${y} T564 ${y} C564 256 536 270 500 270 C464 270 436 256 436 ${y} Z`);
    }
    const bubbles = $('#flask-bubbles');
    if (bubbles) {
      bubbles.innerHTML = state.heat > 40 && loaded > 0
        ? `<circle cx="475" cy="225" r="4" fill="#fff3d1" opacity=".7"/><circle cx="512" cy="212" r="5" fill="#fff3d1" opacity=".6"/><circle cx="530" cy="235" r="3" fill="#fff3d1" opacity=".65"/>`
        : '';
    }
  }

  function bottleHtml(t, idx, isProduct) {
    const qty = isProduct ? state.coeffs[idx] : state.input[idx];
    return `<div class="bottle ${isProduct ? 'product-bottle' : ''}" ${isProduct
      ? `role="button" tabindex="0" data-product="${idx}" title="${esc(L().productHint)}"`
      : ''}>
      <div class="bottle-glyph" style="--tint:${esc(t.tint)}">
        <span class="bottle-fill"></span>
        <span class="bottle-sym">${esc(t.sym)}</span>
      </div>
      <div class="bottle-name">${esc(state.lang === 'fr' ? t.fr : t.name)}</div>
      ${isProduct
        ? `<span class="product-qty">${qty} ${esc(t.sym)}</span>`
        : `<button type="button" class="pour-btn" data-pour="${idx}">${L().pour} <b data-pour-qty="${idx}">${qty}</b></button>`}
    </div>`;
  }

  function renderBench() {
    const o = currentOrder();
    $('#reagents').innerHTML = o.left.map((t, i) => bottleHtml(t, i, false)).join('');
    $('#products').innerHTML = o.right.map((t, j) => bottleHtml(t, o.left.length + j, true)).join('');
    $('#btn-ignite').innerHTML = state.finished
      ? `⟲ <span>${L().reset}</span>`
      : `🔥 <span>${L().ignite}</span>`;
    $('#btn-stoke').textContent = L().stoke;
    $('#btn-reset').innerHTML = `⟲ <span>${L().reset}</span>`;
    $('#btn-sound').textContent = state.sound ? (state.lang === 'fr' ? '🔊 Son on' : '🔊 声音开') : (state.lang === 'fr' ? '🔇 Son off' : '🔇 声音关');
    $('#btn-full').textContent = state.lang === 'fr' ? '⛶ Plein écran' : '⛶ 全屏';
    $('#btn-bubble-close').textContent = '×';
    $('#npc-text').textContent = L().newOrder;
  }

  function toast(msg) {
    const el = $('#scene-toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function nudgeCoeffs() {
    const btns = document.querySelectorAll('#equation-bar .coeff-btn');
    btns.forEach((b) => { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); });
    clearTimeout(nudgeCoeffs._t);
    nudgeCoeffs._t = setTimeout(() => btns.forEach((b) => b.classList.remove('nudge')), 1800);
  }
  function explainProduct() { toast(L().productHint); nudgeCoeffs(); }

  let lastFeedback = null;
  function clearTransient() {
    clearTimeout(toast._t);
    $('#scene-toast').hidden = true;
    document.querySelectorAll('#equation-bar .coeff-btn.nudge').forEach((b) => b.classList.remove('nudge'));
    renderFeedback(null);
  }
  function renderFeedback(res) {
    const panel = $('#feedback-panel');
    const o = currentOrder();
    const u = L();
    lastFeedback = res || null;
    if (!res) { panel.hidden = true; panel.innerHTML = ''; return; }
    const videos = videosFor(o);
    const q = encodeURIComponent(txt(o.title) + ' ' + txt(o.tag) + ' cours Terminale STL');
    const videoCards = videos.map((v) =>
      `<a class="video-link" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">▶ ${esc(v.title)} <small>· ${esc(v.channel || '')}</small></a>`
    ).join('');
    const shown = res.attempt || o.balanced;
    panel.hidden = false;
    panel.innerHTML = `<div class="feedback-head">
        <span class="feedback-badge ${res.ok ? 'ok' : 'bad'}">${res.ok ? '✓ ' : '✕ '}${esc(res.title)}</span>
        <span class="feedback-math">${esc(shown.map((n, i) => {
          const sym = i < o.left.length ? o.left[i].sym : o.right[i - o.left.length].sym;
          const op = i === 0 ? '' : (i === o.left.length ? ' → ' : ' + ');
          return op + n + ' ' + sym;
        }).join(''))}</span>
      </div>
      <p class="feedback-explain"><b>${u.detail}${sep()}</b>${esc(txt(o.explain))}</p>
      ${videoCards ? `<div class="video-help"><span style="font-size:.8rem;font-weight:750;color:#6b4a34">${u.videos}${sep()}</span>${videoCards}</div>` : ''}
      <div class="feedback-actions">
        <button type="button" data-fb="next">${esc(res.nextLabel || (res.ok ? u.next : u.retry))}</button>
        <button type="button" class="secondary" data-fb="hint">${u.hint}${sep()} ${esc(txt(o.hint))}</button>
      </div>
      <div style="margin-top:8px"><a class="video-link" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">🔎 ${u.searchVideo}</a></div>`;
  }

  function renderAll() {
    renderDisciplines(); renderLevels(); renderHud(); renderEquation(); renderScales(); renderBench();
  }

  /* ---------- 游戏动作 ---------- */
  function resetRound() {
    const o = currentOrder();
    state.coeffs = Array(termCount(o)).fill(1);
    state.input = o.left.map(() => 0);
    state.target = targetFor(o, state.round);
    state.heat = 100;
    state.finished = false;
    clearTransient();
    renderAll();
  }

  // 「Recommencer」必须是彻底清空：系数、投料、旧报错与卡死状态一并复位
  function resetBench() {
    if (state.finished) {
      state.round = 1; state.coins = 0; state.lives = MAX_LIVES;
      save();
    }
    resetRound();
  }

  function selectOrder(id) {
    state.orderId = id;
    const o = currentOrder();
    state.disc = o.discipline;
    state.round = 1; state.coins = 0; state.lives = MAX_LIVES;
    save(); resetRound();
  }

  function selectDiscipline(id) {
    if (!DATA.disciplines.some((d) => d.id === id)) return;
    state.disc = id;
    const first = DATA.orders.find((o) => o.discipline === id);
    if (first) selectOrder(first.id);
  }

  function pour(i) {
    if (state.finished) return;
    const o = currentOrder();
    if (!Number.isInteger(i) || i < 0 || i >= o.left.length) return;
    state.input[i] = Math.min(9, state.input[i] + 1);
    if (lastFeedback) renderFeedback(null);
    beep('pour');
    renderScales(); renderBench();
  }

  function toggleCoeff(i, delta) {
    if (state.finished) return;
    const n = termCount(currentOrder());
    if (!Number.isInteger(i) || i < 0 || i >= n) return;
    const cur = state.coeffs[i] || 1;
    state.coeffs[i] = Math.max(1, Math.min(9, cur + (delta || 1)));
    if (lastFeedback) renderFeedback(null);
    beep('pour');
    renderEquation(); renderBench();
  }

  function stoke() {
    state.heat = 100;
    beep('stoke');
    renderScales();
    toast(L().letItBurn);
  }

  function ignite() {
    const o = currentOrder();
    const u = L();
    if (state.finished) { resetBench(); toast(u.newOrder); return; }
    if (!balancedOk(o, state.coeffs)) {
      state.lives = Math.max(0, state.lives - 1);
      beep('bad');
      nudgeCoeffs();
      toast(u.balanceTip);
      const bankrupt = state.lives === 0;
      if (bankrupt) {
        state.round = 1; state.coins = 0;
        save(); renderHud();
        renderFeedback({ ok: false, title: u.wrongBalance, attempt: state.coeffs.slice(), nextLabel: u.again });
        state.finished = true;
        renderBench();
        return;
      }
      renderHud();
      renderFeedback({ ok: false, title: u.wrongBalance, attempt: state.coeffs.slice(), nextLabel: u.retry });
      return;
    }
    const b = o.balanced;
    const extent = Math.min(...o.left.map((_, i) => state.input[i] / b[i]));
    const produced = extent * b[o.left.length]; // 主产物 mol
    const leftover = o.left.some((_, i) => state.input[i] !== extent * b[i]);
    const perfect = Math.abs(produced - state.target) < 1e-9 && !leftover;
    const enough = Math.abs(produced - state.target) < 1e-9;

    if (perfect) {
      const gain = rewardFor(state.target);
      state.coins += gain;
      beep('ok');
      toast(`${u.perfect} +${gain} 🪙`);
      state.history.unshift({ id: o.id, result: 'ok', at: Date.now(), coins: gain });
      state.history = state.history.slice(0, 5);
      if (state.round >= ROUNDS) {
        if (state.coins >= RENT) {
          state.finished = true;
          state.completed[o.id] = true;
          save();
          renderAll();
          renderFeedback({ ok: true, title: u.rentPaid, nextLabel: u.again });
          return;
        }
        state.lives = Math.max(0, state.lives - 1);
        save(); renderAll();
        renderFeedback({ ok: false, title: u.short, nextLabel: u.again });
        return;
      }
      state.finished = true;
      state.round += 1;
      save(); renderHud();
      setTimeout(() => resetRound(), 450);
      return;
    }

    state.lives = Math.max(0, state.lives - 1);
    beep('bad');
    state.history.unshift({ id: o.id, result: 'bad', at: Date.now(), produced, target: state.target });
    state.history = state.history.slice(0, 5);
    save();
    const title = enough ? u.leftover : (produced > state.target ? u.excess : u.short);
    renderHud();
    renderFeedback({ ok: false, title, nextLabel: state.lives > 0 ? u.retry : u.again });
    if (state.lives === 0) {
      state.finished = true;
      state.round = 1; state.coins = 0;
      save(); renderHud(); renderBench();
    }
  }

  function nextAfterFeedback() {
    const o = currentOrder();
    const u = L();
    if (state.finished && state.completed[o.id]) {
      const list = DATA.orders.filter((x) => x.discipline === state.disc);
      const idx = list.findIndex((x) => x.id === o.id);
      const next = list[(idx + 1) % list.length];
      selectOrder(next.id);
      return;
    }
    if (state.finished) {
      state.round = 1; state.coins = 0; state.lives = MAX_LIVES;
      save(); resetRound();
      return;
    }
    // 单次失误后清空投料，保留当前订单与配平系数，方便按解析立即重试
    state.input = o.left.map(() => 0);
    state.heat = 100;
    renderFeedback(null);
    renderScales(); renderBench();
    toast(u.hint + sep() + ' ' + txt(o.hint));
  }

  function toggleLang() {
    state.lang = state.lang === 'zh' ? 'fr' : 'zh';
    save(); renderAll();
  }
  function toggleSound() {
    state.sound = !state.sound;
    save(); renderBench();
  }
  function toggleFull() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  /* ---------- 事件绑定 ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target;
    const disc = t.closest('[data-disc]');
    if (disc) { selectDiscipline(disc.dataset.disc); return; }
    const lv = t.closest('[data-order]');
    if (lv) { selectOrder(lv.dataset.order); return; }
    const coeff = t.closest('[data-coeff]');
    if (coeff) { toggleCoeff(Number(coeff.dataset.coeff), e.shiftKey ? -1 : 1); return; }
    const pourBtn = t.closest('[data-pour]');
    if (pourBtn) { pour(Number(pourBtn.dataset.pour)); return; }
    if (t.closest('[data-product]')) { explainProduct(); return; }
    const fb = t.closest('[data-fb]');
    if (fb) { if (fb.dataset.fb === 'next') nextAfterFeedback(); return; }
    if (t.closest('#btn-ignite')) { ignite(); return; }
    if (t.closest('#btn-stoke')) { stoke(); return; }
    if (t.closest('#btn-reset')) { resetBench(); toast(L().newOrder); return; }
    if (t.closest('#btn-bubble-close')) { $('#npc-bubble').hidden = true; return; }
    if (t.closest('#btn-lang')) { toggleLang(); return; }
    if (t.closest('#btn-sound')) { toggleSound(); return; }
    if (t.closest('#btn-full')) { toggleFull(); return; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.target && e.target.closest && e.target.closest('[data-product]') && (e.key === 'Enter' || e.key === ' ')) {
      explainProduct(); e.preventDefault(); return;
    }
    if (e.key === '1' || e.key === '2' || e.key === '3') { pour(Number(e.key) - 1); e.preventDefault(); }
    else if (e.key === 'Enter') { ignite(); e.preventDefault(); }
    else if (e.key.toLowerCase() === 'r') { resetBench(); toast(L().newOrder); }
  });

  // 首次进入：以化学与材料科学的《一个原子都不浪费》为默认体验，贴合 reaction 参照
  if (!state.orderId) { state.disc = 'chimie'; state.orderId = 'mgo'; }
  resetRound();
  loadVideos().then(() => { renderAll(); if (lastFeedback) renderFeedback(lastFeedback); });
})();
