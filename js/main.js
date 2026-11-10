// Uygulama: torba ayarları, kura akışı (oynat/duraklat/hız/bitir), sonuç panelleri, paylaşım.
import {
  Draw,
  validateConfig,
  buildFixture,
  encodeShare,
  decodeShare,
  secureRandom,
  matchesPerTeam,
  compactSteps,
  replaySteps,
  shuffle,
} from './draw.js';
import { POT_COLORS, DEFAULT_TEAMS, DEFAULT_TITLE, defaultConfig, chunk } from './teams.js';

const STORE_CFG = 'kura:config:v1';
const STORE_RES = 'kura:result:v1';
const SPEEDS = [1, 2, 4];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const potColor = (p) => POT_COLORS[p % POT_COLORS.length];
const potLabel = (p) => `TORBA ${p + 1}`;
/** "Torba 1'den", "Torba 3'ten" … */
const fromPot = (p) => `Torba ${p + 1}${["'dan", "'den", "'den", "'ten", "'ten", "'ten", "'dan", "'den", "'den", "'dan"][(p + 1) % 10]}`;

const store = {
  get(k) {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* gizli sekme vb. */
    }
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* yok say */
    }
  },
};

const S = {
  config: null,
  teams: [],
  mode: 'idle', // idle | running | paused | done
  steps: [],
  index: 0,
  draw: null,
  live: null,
  fixture: null,
  speedIdx: 0,
  stepOnce: false,
  finishing: false,
  cancel: false,
  loop: null,
  waiter: null,
  tab: 'matches',
  flash: null,
  shared: false,
};
let scene = null;

/* --------------------------------- ayarlar --------------------------------- */

function loadConfig() {
  const c = store.get(STORE_CFG);
  if (c && !validateConfig(c).length) return { title: c.title || DEFAULT_TITLE, pots: c.pots, own: c.own, cross: c.cross, homeAway: !!c.homeAway };
  return defaultConfig();
}

const perTeam = () => matchesPerTeam(S.config);
const totalMatches = () => (S.teams.length * perTeam()) / 2;
const reqFor = (teamPot, q) => (teamPot === q ? S.config.own : S.config.cross);

function teamsOf(cfg) {
  return new Draw(cfg, () => 0).teams;
}

function sceneSetup() {
  if (!scene) return;
  scene.setup(
    S.config.pots.map((pot, p) => ({
      label: potLabel(p),
      color: potColor(p),
      teams: S.teams.filter((t) => t.pot === p).map((t) => ({ id: t.id, name: t.name })),
    })),
  );
}

function ruleSentence(cfg, html = true) {
  const b = (s) => (html ? `<b>${s}</b>` : s);
  const parts = [];
  if (cfg.own) parts.push(b(`kendi torbasından ${cfg.own}`));
  if (cfg.cross && cfg.pots.length > 1) parts.push(b(`diğer her torbadan ${cfg.cross}`));
  return `Her takım ${parts.join(', ')} rakiple eşleşir.`;
}

/* ------------------------------- kura akışı ------------------------------- */

function freshLive() {
  return { opps: S.teams.map(() => []), log: [], mainDrawn: new Set(), current: null, matchCount: 0 };
}

function applyStep(st, animated) {
  const L = S.live;
  if (st.type === 'main') {
    L.current = { team: st.team, pot: st.pot };
    L.mainDrawn.add(st.team);
    L.log.push({ type: 'main', team: st.team, pot: st.pot, count: st.count, existing: st.existing.slice() });
  } else {
    L.opps[st.team].push(st.opp);
    L.opps[st.opp].push(st.team);
    L.matchCount++;
    L.log.push({ type: 'opp', team: st.team, opp: st.opp, pot: st.pot, count: st.count });
    S.flash = animated ? [st.team, st.opp] : null;
    if (scene && S.mode !== 'done') for (const t of [st.team, st.opp]) if (L.opps[t].length === perTeam()) scene.setDone(t, true);
  }
}

function applyTimeScale() {
  if (!scene) return;
  if (S.finishing) scene.timeScale = 1e5;
  else if (S.mode === 'paused' && !S.stepOnce) scene.timeScale = 0;
  else scene.timeScale = SPEEDS[S.speedIdx];
}

function wake() {
  if (S.waiter) {
    const w = S.waiter;
    S.waiter = null;
    w();
  }
}

async function showBall(team, candidates, targetEl, onArrive) {
  if (scene && !S.finishing) {
    await scene.drawBall(team, { candidates, targetEl, onArrive });
  } else {
    if (!S.finishing) await sleep(450 / SPEEDS[S.speedIdx]);
    onArrive();
  }
}

async function animateStep(st) {
  if (st.type === 'main') {
    panelBuild(st.pot);
    setStatus(`<b>${fromPot(st.pot)}</b> takım çekiliyor… <small>${st.count} top</small>`);
    await showBall(st.team, st.candidates, $('#slotMain'), () => {
      applyStep(st, true);
      panelSetMain(st.team, st.existing);
      renderResults();
    });
  } else {
    const slot = panelNextSlot(st.pot);
    const main = S.teams[st.team].name;
    setStatus(
      `<b>${esc(main)}</b> için <b style="color:${potColor(st.pot)}">${fromPot(st.pot)}</b> rakip çekiliyor… <small>${
        st.count === 1 ? 'tek uygun top' : `${st.count} uygun top`
      }</small>`,
    );
    await showBall(st.opp, st.candidates, slot, () => {
      applyStep(st, true);
      panelFill(slot, st.opp);
      renderResults();
    });
  }
}

async function playLoop() {
  while (S.index < S.steps.length && !S.finishing) {
    if (S.mode === 'paused' && !S.stepOnce) {
      await new Promise((r) => (S.waiter = r));
      continue;
    }
    await animateStep(S.steps[S.index]);
    S.index++;
    if (S.stepOnce) {
      S.stepOnce = false;
      applyTimeScale();
      renderControls();
    }
  }
  if (S.cancel) return;
  if (S.finishing) {
    while (S.index < S.steps.length) applyStep(S.steps[S.index++], false);
    if (scene) await scene.settle();
  }
  completeDraw();
}

function startDraw() {
  if (S.loop) return;
  const errs = validateConfig(S.config);
  if (errs.length) {
    toast(errs[0]);
    openSetup();
    return;
  }
  const d = new Draw(S.config, secureRandom);
  S.steps = d.run();
  S.draw = d;
  S.teams = d.teams;
  S.index = 0;
  S.live = freshLive();
  S.fixture = null;
  S.flash = null;
  S.mode = 'running';
  S.finishing = false;
  S.cancel = false;
  S.stepOnce = false;
  S.shared = false;
  clearHash();
  store.del(STORE_RES);
  if (scene) scene.resetBalls();
  applyTimeScale();
  renderAll();
  S.loop = playLoop()
    .catch((err) => {
      console.error(err);
      toast(`Hata: ${err.message}`);
    })
    .finally(() => {
      S.loop = null;
    });
}

function togglePause() {
  if (S.mode === 'running') S.mode = 'paused';
  else if (S.mode === 'paused') S.mode = 'running';
  else return;
  applyTimeScale();
  wake();
  renderControls();
  $('#drawPanel').classList.toggle('is-paused', S.mode === 'paused');
}

function stepOne() {
  if (S.mode !== 'paused') return;
  S.stepOnce = true;
  applyTimeScale();
  wake();
}

function finishNow() {
  if (!S.loop) return;
  S.finishing = true;
  if (S.mode === 'paused') S.mode = 'running';
  applyTimeScale();
  wake();
  renderControls();
}

function cycleSpeed() {
  S.speedIdx = (S.speedIdx + 1) % SPEEDS.length;
  applyTimeScale();
  renderControls();
}

async function cancelRun() {
  if (!S.loop) return;
  S.cancel = true;
  S.finishing = true;
  applyTimeScale();
  wake();
  await S.loop;
  if (scene) await scene.settle();
}

async function restart() {
  if (S.loop) {
    if (!confirm('Devam eden kura iptal edilsin mi?')) return;
    await cancelRun();
  }
  resetToIdle();
  renderAll();
}

function resetToIdle() {
  S.mode = 'idle';
  S.steps = [];
  S.index = 0;
  S.draw = null;
  S.live = null;
  S.fixture = null;
  S.flash = null;
  S.cancel = false;
  S.finishing = false;
  S.stepOnce = false;
  S.shared = false;
  S.teams = teamsOf(S.config);
  store.del(STORE_RES);
  clearHash();
  if (scene) scene.resetBalls();
  applyTimeScale();
}

function completeDraw() {
  S.mode = 'done';
  S.finishing = false;
  S.live.current = null;
  S.flash = null;
  S.fixture = buildFixture(S.draw, { homeAway: S.config.homeAway, rng: secureRandom });
  store.set(STORE_RES, payload());
  applyTimeScale();
  if (scene) {
    scene.resetBalls();
    scene.celebrate(POT_COLORS.slice(0, S.config.pots.length));
  }
  renderAll();
  toast('Kura tamamlandı!');
}

/* -------------------------------- paylaşım -------------------------------- */

function payload() {
  const c = S.config;
  return {
    v: 1,
    t: c.title,
    p: c.pots,
    o: c.own,
    c: c.cross,
    h: c.homeAway ? 1 : 0,
    s: compactSteps(S.steps),
    f: S.fixture.matches.map((m) => [m.home, m.away, m.week]),
    l: S.fixture.labels,
    d: Date.now(),
  };
}

function loadPayload(pl) {
  const cfg = {
    title: String(pl.t || DEFAULT_TITLE).slice(0, 40),
    pots: pl.p,
    own: pl.o,
    cross: pl.c,
    homeAway: !!pl.h,
  };
  const { draw, steps } = replaySteps(cfg, pl.s);
  const keys = new Set(draw.edges.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)));
  let fixture = null;
  if (Array.isArray(pl.f) && pl.f.length === draw.edges.length) {
    const seen = new Set();
    const ok = pl.f.every(([h, a, w]) => {
      const k = h < a ? `${h}-${a}` : `${a}-${h}`;
      if (!keys.has(k) || seen.has(k) || !Number.isInteger(w) || w < -1) return false;
      seen.add(k);
      return true;
    });
    if (ok) {
      const wc = Math.max(...pl.f.map((m) => m[2])) + 1;
      fixture = {
        homeAway: cfg.homeAway,
        labels: Array.isArray(pl.l) ? pl.l.map(String) : null,
        weekCount: wc,
        matches: pl.f.map(([home, away, week]) => ({ home, away, week })),
      };
    }
  }
  S.config = cfg;
  S.draw = draw;
  S.teams = draw.teams;
  S.steps = steps;
  S.index = steps.length;
  S.mode = 'done';
  S.live = freshLive();
  steps.forEach((st) => applyStep(st, false));
  S.live.current = null;
  S.flash = null;
  S.fixture = fixture || buildFixture(draw, { homeAway: cfg.homeAway, rng: secureRandom });
}

function shareUrl() {
  return `${location.origin}${location.pathname}#r=${encodeShare(payload())}`;
}

function clearHash() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function needDone() {
  if (S.mode === 'done') return true;
  toast(S.mode === 'idle' ? 'Önce kurayı çek.' : 'Kura bitince kopyalayabilirsin.');
  return false;
}

async function doCopy() {
  if (!needDone()) return;
  toast((await copyText(resultText())) ? 'Sonuçlar kopyalandı — WhatsApp’a yapıştırabilirsin.' : 'Kopyalanamadı.');
}

async function doShare() {
  if (!needDone()) return;
  const url = shareUrl();
  if (navigator.share) {
    try {
      await navigator.share({ title: `${S.config.title} — Kura sonuçları`, url });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  toast((await copyText(url)) ? 'Sonuç linki kopyalandı.' : 'Link kopyalanamadı.');
}

function sortedOpps(t) {
  return S.live.opps[t].slice().sort((a, b) => S.teams[a].pot - S.teams[b].pot);
}

function weekGroups() {
  const fx = S.fixture;
  const byPot = (m) => Math.min(S.teams[m.home].pot, S.teams[m.away].pot) * 100 + Math.min(m.home, m.away);
  if (!fx.weekCount) return [{ title: 'Maçlar', label: null, matches: fx.matches.slice().sort((a, b) => byPot(a) - byPot(b)) }];
  const out = [];
  for (let w = 0; w < fx.weekCount; w++) {
    out.push({
      title: `${w + 1}. Hafta`,
      label: fx.labels ? fx.labels[w] : null,
      matches: fx.matches.filter((m) => m.week === w).sort((a, b) => byPot(a) - byPot(b)),
    });
  }
  return out;
}

function resultText() {
  const c = S.config;
  const name = (t) => S.teams[t].name;
  const L = [`🏆 ${c.title} — Kura Sonuçları`, `${S.teams.length} takım · ${c.pots.length} torba · her takım ${perTeam()} maç`, ''];
  c.pots.forEach((_, p) => {
    L.push(`🎱 ${potLabel(p)}`);
    S.teams
      .filter((t) => t.pot === p)
      .forEach((t) => L.push(`• ${t.name}: ${sortedOpps(t.id).map((o) => `${name(o)} (T${S.teams[o].pot + 1})`).join(', ')}`));
    L.push('');
  });
  L.push(`📅 FİKSTÜR${S.fixture.homeAway ? ' (ilk yazılan ev sahibi)' : ''}`);
  for (const g of weekGroups()) {
    L.push(`— ${g.title}${g.label ? ` (${g.label})` : ''} —`);
    g.matches.forEach((m) => L.push(`${name(m.home)} - ${name(m.away)}`));
    L.push('');
  }
  L.push(location.origin + location.pathname);
  return L.join('\n');
}

/* --------------------------------- çizim --------------------------------- */

function renderAll() {
  $('#brandTitle').textContent = S.config.title;
  document.title = `Kura Çekimi · ${S.config.title}`;
  renderControls();
  renderPanel();
  renderResults();
}

function renderControls() {
  const m = S.mode;
  const live = m === 'running' || m === 'paused';
  $('#btnStart').hidden = m !== 'idle';
  $('#btnPause').hidden = !live;
  $('#btnStep').hidden = m !== 'paused';
  $('#btnSpeed').hidden = !live;
  $('#btnFinish').hidden = !live;
  $('#btnRestart').hidden = m !== 'done';
  $('#btnPause').innerHTML =
    m === 'paused' ? '<svg><use href="#i-play"/></svg><span>Devam</span>' : '<svg><use href="#i-pause"/></svg><span>Duraklat</span>';
  $('#btnSpeed').textContent = `${SPEEDS[S.speedIdx]}×`;
  $('#btnFinish').disabled = S.finishing;
  $('#btnSetup').disabled = live;
  $('#btnSetup').title = live ? 'Kura sürerken torbalar düzenlenemez' : 'Torbaları ve kuralı düzenle';
}

function setStatus(html) {
  const el = $('#dpStatus');
  if (el) el.innerHTML = html;
}

function progressHtml() {
  const pct = S.live ? Math.round((S.live.matchCount / totalMatches()) * 100) : 0;
  return `<div class="dp-progress" title="${S.live ? S.live.matchCount : 0}/${totalMatches()} maç"><i style="width:${pct}%"></i></div>`;
}

function updateProgress() {
  const bar = $('#drawPanel .dp-progress i');
  if (bar && S.live) bar.style.width = `${Math.round((S.live.matchCount / totalMatches()) * 100)}%`;
  const cnt = $('#dpCount');
  if (cnt && S.live) cnt.textContent = `${S.live.matchCount}/${totalMatches()} maç`;
}

function renderPanel() {
  const dp = $('#drawPanel');
  dp.classList.toggle('is-paused', S.mode === 'paused');
  const c = S.config;
  if (S.mode === 'idle') {
    dp.innerHTML = `
      <div class="dp-intro">
        <div class="dp-chips">
          <span>${S.teams.length} takım</span><span>${c.pots.length} torba</span><span>Takım başı ${perTeam()} maç</span><span>Toplam ${totalMatches()} maç</span>
        </div>
        <p>${ruleSentence(c)}</p>
        <p class="muted">Torba 1’den başlayarak takımlar sırayla çekilir; rakipler yalnızca kuralı bozmayan (parlayan) toplar arasından çekilir — kura asla çıkmaza girmez. Torbaları düzenlemek için <b>Torbalar</b>’a dokun.</p>
      </div>`;
    return;
  }
  if (S.mode === 'done') {
    const fx = S.fixture;
    dp.innerHTML = `
      ${progressHtml()}
      <div class="dp-done">
        <div>
          <div class="dp-done-title">${S.shared ? 'Paylaşılan kura sonucu' : 'Kura tamamlandı'}</div>
          <div class="dp-done-sub">${S.teams.length} takım · ${totalMatches()} maç${fx.weekCount ? ` · ${fx.weekCount} hafta` : ''}</div>
        </div>
        <div class="dp-done-actions">
          <button class="btn" data-act="copy"><svg><use href="#i-copy"/></svg><span>Metni kopyala</span></button>
          <button class="btn" data-act="share"><svg><use href="#i-share"/></svg><span>Linki paylaş</span></button>
          <button class="btn ghost" data-act="fixture"><span>Fikstürü gör</span></button>
        </div>
      </div>`;
    return;
  }
  if (!$('#slotMain')) {
    dp.innerHTML = `${progressHtml()}<div class="dp-status" id="dpStatus">Kura başlıyor…</div>`;
  }
}

function panelBuild(pot) {
  const c = S.config;
  let slots = '';
  for (let q = 0; q < c.pots.length; q++) {
    for (let j = 0; j < reqFor(pot, q); j++) {
      slots += `<div class="slot" data-pot="${q}" style="--pc:${potColor(q)}"><span class="pb">T${q + 1}${q === pot ? ' · kendi' : ''}</span><span class="nm"></span></div>`;
    }
  }
  $('#drawPanel').innerHTML = `
    ${progressHtml()}
    <div class="dp-top"><div class="dp-status" id="dpStatus"></div><div class="dp-count" id="dpCount">${S.live.matchCount}/${totalMatches()} maç</div></div>
    <div class="dp-row">
      <div class="slot main active" id="slotMain" style="--pc:${potColor(pot)}"><span class="pb">${potLabel(pot)}</span><span class="nm">?</span></div>
      <div class="dp-vs">rakipleri</div>
      <div class="dp-opps">${slots}</div>
    </div>`;
}

function panelSetMain(team, existing) {
  const el = $('#slotMain');
  if (!el) return;
  el.classList.remove('active');
  el.classList.add('filled', 'pop');
  $('.nm', el).textContent = S.teams[team].name;
  existing
    .slice()
    .sort((a, b) => S.teams[a].pot - S.teams[b].pot)
    .forEach((o, i) => {
      const slot = $$(`.dp-opps .slot[data-pot="${S.teams[o].pot}"]:not(.filled)`)[0];
      if (!slot) return;
      slot.classList.add('filled', 'pre', 'pop');
      slot.style.animationDelay = `${0.08 * i}s`;
      $('.nm', slot).textContent = S.teams[o].name;
    });
  if (existing.length) setStatus(`<b>${esc(S.teams[team].name)}</b> · ${existing.length} rakibi önceki çekilişlerden belli`);
}

function panelNextSlot(q) {
  $$('.dp-opps .slot.active').forEach((s) => s.classList.remove('active'));
  const slot = $$(`.dp-opps .slot[data-pot="${q}"]:not(.filled)`)[0] || null;
  if (slot) slot.classList.add('active');
  return slot;
}

function panelFill(slot, team) {
  if (!slot) return;
  slot.classList.remove('active');
  slot.classList.add('filled', 'pop');
  slot.style.animationDelay = '0s';
  $('.nm', slot).textContent = S.teams[team].name;
  updateProgress();
}

function renderResults() {
  renderMatches();
  renderFixture();
  renderLog();
  updateProgress();
}

function renderMatches() {
  const c = S.config;
  const cur = S.live && S.live.current ? S.live.current.team : -1;
  const flash = new Set(S.flash ? [`${S.flash[0]}-${S.flash[1]}`, `${S.flash[1]}-${S.flash[0]}`] : []);
  let html = '';
  if (S.mode === 'idle') html += `<p class="note">Kura başlamadı. Torbalar aşağıda — değiştirmek için <b>Torbalar</b>.</p>`;
  c.pots.forEach((_, p) => {
    html += `<section class="pot-block" style="--pc:${potColor(p)}"><h3><span class="dot"></span>${potLabel(p)}</h3><div class="team-list">`;
    for (const t of S.teams.filter((x) => x.pot === p)) {
      const opps = S.live ? S.live.opps[t.id] : [];
      const done = S.live && opps.length === perTeam();
      let chips = '';
      for (let q = 0; q < c.pots.length; q++) {
        const inQ = opps.filter((o) => S.teams[o].pot === q);
        for (let j = 0; j < reqFor(p, q); j++) {
          const o = inQ[j];
          chips +=
            o === undefined
              ? `<span class="opp empty" style="--pc:${potColor(q)}"><b>T${q + 1}</b><span>—</span></span>`
              : `<span class="opp${flash.has(`${t.id}-${o}`) ? ' flash' : ''}" style="--pc:${potColor(q)}"><b>T${q + 1}</b><span>${esc(S.teams[o].name)}</span></span>`;
        }
      }
      html += `<div class="team-card${t.id === cur ? ' is-main' : ''}${done && S.mode !== 'done' ? ' is-done' : ''}">
        <div class="tc-name"><span>${esc(t.name)}</span>${done && S.mode !== 'done' ? '<i class="ok">✓</i>' : ''}</div>
        <div class="tc-opps">${chips}</div></div>`;
    }
    html += '</div></section>';
  });
  $('#tab-matches').innerHTML = html;
}

function renderFixture() {
  const el = $('#tab-fixture');
  if (S.mode !== 'done' || !S.fixture) {
    el.innerHTML = `<p class="note">Fikstür kura tamamlanınca oluşur.${
      S.live ? ` Şu ana kadar <b>${S.live.matchCount}/${totalMatches()}</b> maç belli.` : ''
    }</p>`;
    return;
  }
  const name = (t) => esc(S.teams[t].name);
  const dot = (t) => `<i style="--pc:${potColor(S.teams[t].pot)}"></i>`;
  let html = '';
  if (S.fixture.weekCount)
    html += `<p class="note">Her takım her hafta tam 1 maç yapar.${S.fixture.homeAway ? ' Soldaki takım ev sahibi.' : ''}</p>`;
  else if (S.fixture.homeAway) html += '<p class="note">Soldaki takım ev sahibi.</p>';
  for (const g of weekGroups()) {
    html += `<section class="week"><h3><span>${g.title}</span>${g.label ? `<small>${esc(g.label)}</small>` : ''}</h3>`;
    for (const m of g.matches)
      html += `<div class="fx"><span class="t home"><span class="tn">${name(m.home)}</span>${dot(m.home)}</span><span class="vs">${
        S.fixture.homeAway ? '–' : 'vs'
      }</span><span class="t away">${dot(m.away)}<span class="tn">${name(m.away)}</span></span></div>`;
    html += '</section>';
  }
  el.innerHTML = html;
}

function renderLog() {
  const el = $('#tab-log');
  if (!S.live || !S.live.log.length) {
    el.innerHTML = '<p class="note">Kura başlayınca her çekiliş burada sırayla listelenir — kaç top arasından çekildiği dahil.</p>';
    return;
  }
  const name = (t) => esc(S.teams[t].name);
  let n = 0;
  let html = '<ol class="log">';
  for (const e of S.live.log) {
    if (e.type === 'main') {
      n++;
      const pre = e.existing.length
        ? `<div class="lg-pre">Önceden belli: ${e.existing.map((o) => `${name(o)} <em>T${S.teams[o].pot + 1}</em>`).join(', ')}</div>`
        : '';
      html += `<li class="lg-main" style="--pc:${potColor(e.pot)}"><span class="lg-n">${n}</span><div><b>${name(e.team)}</b> <small>${potLabel(
        e.pot,
      )} · ${e.count} top arasından</small>${pre}</div></li>`;
    } else {
      html += `<li class="lg-opp" style="--pc:${potColor(e.pot)}"><span class="lg-arrow">↳</span><em>T${e.pot + 1}</em> <b>${name(e.opp)}</b> <small>${
        e.count === 1 ? 'tek uygun top' : `${e.count} uygun top arasından`
      }</small></li>`;
    }
  }
  el.innerHTML = `${html}</ol>`;
}

function setTab(tab) {
  S.tab = tab;
  $$('.tab').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $$('.tabpanel').forEach((p) => (p.hidden = p.id !== `tab-${tab}`));
}

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* --------------------------------- ayar ekranı --------------------------------- */

let edit = null;

function openSetup() {
  if (S.loop) return;
  edit = { pots: S.config.pots.map((p) => p.slice()), sel: null };
  $('#fTitle').value = S.config.title;
  const M = edit.pots[0].length;
  $('#fOwn').innerHTML = Array.from({ length: M }, (_, i) => `<option value="${i}">${i}</option>`).join('');
  $('#fCross').innerHTML = Array.from({ length: M + 1 }, (_, i) => `<option value="${i}">${i}</option>`).join('');
  $('#fOwn').value = String(S.config.own);
  $('#fCross').value = String(S.config.cross);
  $('#fHA').checked = !!S.config.homeAway;
  $('#setupErrors').innerHTML = '';
  renderPotsEdit();
  updateRuleSum();
  $('#setup').showModal();
}

function renderPotsEdit() {
  $('#potsEdit').innerHTML = edit.pots
    .map(
      (pot, p) => `<div class="pot-edit" style="--pc:${potColor(p)}"><div class="pe-head">${potLabel(p)}</div>${pot
        .map((name, i) => {
          const sel = edit.sel && edit.sel[0] === p && edit.sel[1] === i;
          return `<div class="pe-row${sel ? ' sel' : ''}"><button type="button" class="swap" data-p="${p}" data-i="${i}" aria-label="${esc(
            name,
          )} — yer değiştir"><svg><use href="#i-swap"/></svg></button><input value="${esc(name)}" data-p="${p}" data-i="${i}" maxlength="32" autocomplete="off" spellcheck="false" aria-label="${potLabel(
            p,
          )} ${i + 1}. takım"></div>`;
        })
        .join('')}</div>`,
    )
    .join('');
}

function readSetup() {
  return {
    title: $('#fTitle').value.trim() || DEFAULT_TITLE,
    pots: edit.pots.map((p) => p.map((n) => n.trim().replace(/\s+/g, ' '))),
    own: Number($('#fOwn').value),
    cross: Number($('#fCross').value),
    homeAway: $('#fHA').checked,
  };
}

function updateRuleSum() {
  const cfg = readSetup();
  const errs = validateConfig(cfg).filter((e) => !/takım adı|birden fazla/.test(e));
  const n = cfg.pots.flat().length;
  const k = matchesPerTeam(cfg);
  $('#ruleSum').innerHTML = errs.length
    ? `<span class="bad">${esc(errs[0])}</span>`
    : `Her takım <b>${k} maç</b> yapar · toplam <b>${(n * k) / 2} maç</b>${k === 4 && cfg.own === 1 && cfg.cross === 1 ? ' <span class="tag">önerilen</span>' : ''}`;
}

function saveSetup(start) {
  const cfg = readSetup();
  const errs = validateConfig(cfg);
  if (errs.length) {
    $('#setupErrors').innerHTML = errs.map((e) => `<div>• ${esc(e)}</div>`).join('');
    return;
  }
  const structural = (c) => JSON.stringify([c.pots, c.own, c.cross, c.homeAway]);
  const changed = structural(cfg) !== structural(S.config);
  S.config = cfg;
  store.set(STORE_CFG, cfg);
  if (changed || S.shared) {
    resetToIdle();
    sceneSetup();
  } else if (S.mode === 'done') {
    store.set(STORE_RES, payload());
  }
  $('#setup').close();
  renderAll();
  if (start) startDraw();
}

/* --------------------------------- olaylar --------------------------------- */

function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

function bindEvents() {
  $('#btnStart').addEventListener('click', startDraw);
  $('#btnPause').addEventListener('click', togglePause);
  $('#btnStep').addEventListener('click', stepOne);
  $('#btnSpeed').addEventListener('click', cycleSpeed);
  $('#btnFinish').addEventListener('click', finishNow);
  $('#btnRestart').addEventListener('click', restart);
  $('#btnSetup').addEventListener('click', openSetup);
  $('#btnCopy').addEventListener('click', doCopy);
  $('#btnShare').addEventListener('click', doShare);
  if (document.fullscreenEnabled) $('#btnFullscreen').addEventListener('click', toggleFullscreen);
  else $('#btnFullscreen').hidden = true;

  $$('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

  $('#drawPanel').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'copy') doCopy();
    else if (act.dataset.act === 'share') doShare();
    else if (act.dataset.act === 'fixture') {
      setTab('fixture');
      $('.results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // ayar ekranı
  const pe = $('#potsEdit');
  pe.addEventListener('input', (e) => {
    const inp = e.target.closest('input[data-p]');
    if (!inp) return;
    edit.pots[+inp.dataset.p][+inp.dataset.i] = inp.value;
  });
  pe.addEventListener('click', (e) => {
    const b = e.target.closest('.swap');
    if (!b) return;
    const p = +b.dataset.p;
    const i = +b.dataset.i;
    if (!edit.sel) edit.sel = [p, i];
    else if (edit.sel[0] === p && edit.sel[1] === i) edit.sel = null;
    else {
      const [p2, i2] = edit.sel;
      [edit.pots[p][i], edit.pots[p2][i2]] = [edit.pots[p2][i2], edit.pots[p][i]];
      edit.sel = null;
    }
    renderPotsEdit();
  });
  const M = () => edit.pots[0].length;
  $('#btnShufflePots').addEventListener('click', () => {
    edit.pots = chunk(shuffle(edit.pots.flat(), secureRandom), M());
    edit.sel = null;
    renderPotsEdit();
  });
  $('#btnSortPots').addEventListener('click', () => {
    edit.pots = chunk(
      edit.pots.flat().slice().sort((a, b) => a.localeCompare(b, 'tr')),
      M(),
    );
    edit.sel = null;
    renderPotsEdit();
  });
  $('#btnDefaultPots').addEventListener('click', () => {
    edit.pots = chunk(DEFAULT_TEAMS, 4);
    edit.sel = null;
    renderPotsEdit();
    updateRuleSum();
  });
  ['#fOwn', '#fCross'].forEach((s) => $(s).addEventListener('change', updateRuleSum));
  $('#btnSave').addEventListener('click', () => saveSetup(false));
  $('#btnSaveStart').addEventListener('click', () => saveSetup(true));
  document.querySelectorAll('#setup [data-close]').forEach((b) => b.addEventListener('click', () => $('#setup').close()));
  $('#setupForm').addEventListener('submit', (e) => e.preventDefault());

  document.addEventListener('keydown', (e) => {
    if ($('#setup').open) return;
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') {
      if (tag === 'BUTTON') return;
      e.preventDefault();
      if (S.mode === 'idle') startDraw();
      else togglePause();
    } else if (e.key === 'ArrowRight') {
      stepOne();
    } else if (e.key === 'f' || e.key === 'F') {
      toggleFullscreen();
    }
  });

  // 3D sahne, üstteki/alttaki menülerin arkasında kalmasın
  const pad = () => scene && scene.setPadding({ top: $('.topbar').offsetHeight + 6, bottom: $('#controls').offsetHeight + 10 });
  new ResizeObserver(pad).observe($('.topbar'));
  new ResizeObserver(pad).observe($('#controls'));
  pad();
}

/* ---------------------------------- açılış ---------------------------------- */

async function init() {
  S.config = loadConfig();
  S.teams = teamsOf(S.config);

  // canvas yazıları için fontları bekle (en fazla 2.5 sn)
  try {
    await Promise.race([Promise.all([document.fonts.load('700 100px Oswald'), document.fonts.load('600 40px Inter')]), sleep(2500)]);
  } catch {
    /* sistem fontu kullanılır */
  }

  try {
    const mod = await import('./scene.js');
    if (mod.webglAvailable()) scene = new mod.DrawScene($('#scene'));
  } catch (e) {
    console.warn('3D sahne açılamadı:', e);
    scene = null;
  }
  if (!scene) {
    $('#fallback').hidden = false;
    $('#scene').hidden = true;
  }

  let loaded = false;
  const m = location.hash.match(/^#r=([\w-]+)/);
  if (m) {
    try {
      loadPayload(decodeShare(m[1]));
      S.shared = true;
      loaded = true;
    } catch (e) {
      console.warn(e);
      clearHash();
      setTimeout(() => toast('Paylaşılan link okunamadı.'), 300);
    }
  }
  if (!loaded) {
    const saved = store.get(STORE_RES);
    if (saved) {
      try {
        loadPayload(saved);
        loaded = true;
      } catch {
        store.del(STORE_RES);
      }
    }
  }
  if (!loaded) S.teams = teamsOf(S.config);

  sceneSetup();
  bindEvents();
  setTab('matches');
  renderAll();
  document.body.classList.add('ready');
  if (new URLSearchParams(location.search).has('debug')) window.kura = { S, scene, SPEEDS };
}

init();
