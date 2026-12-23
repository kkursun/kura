// Kura algoritması — DOM'dan bağımsızdır, Node ile test edilebilir.
//
// Kural: P torba × M takım. Her takım kendi torbasından `own`, diğer her
// torbadan `cross` rakiple eşleşir. (Varsayılan: 2×8, own=4, cross=0 → 4 maç,
// yani ilk 8 ve son 8 birbirinden ayrı.)
//
// Kısıtlar (takım, torba) çiftleri üzerinde olduğu için problem birbirinden
// bağımsız küçük parçalara ayrılır:
//   • her torbanın kendi içi  → `own`-düzenli bir graf
//   • her torba çifti (p, q)  → `cross`-düzenli iki parçalı bir graf
// Her çekilişten önce ilgili parçanın hâlâ tamamlanabilir olduğu kontrol edilir
// (torba içi için geri izleme, torba çifti için max-flow). Böylece kura asla
// çıkmaza girmez ve her adımda yalnızca "geçerli" toplar çekilebilir.

export function secureRandom() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const a = new Uint32Array(1);
    c.getRandomValues(a);
    return a[0] / 4294967296;
  }
  return Math.random();
}

/** Tekrarlanabilir rastgele sayı üreteci (testler için). */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const sum = (a) => a.reduce((x, y) => x + y, 0);

export function matchesPerTeam(cfg) {
  return cfg.own + (cfg.pots.length - 1) * cfg.cross;
}

export function validateConfig(cfg) {
  const errors = [];
  const pots = cfg && cfg.pots;
  if (!Array.isArray(pots) || pots.length < 1) return ['En az bir torba gerekli.'];
  const M = pots[0].length;
  if (M < 2) errors.push('Her torbada en az 2 takım olmalı.');
  if (pots.some((p) => p.length !== M)) errors.push('Tüm torbalarda eşit sayıda takım olmalı.');
  const seen = new Set();
  pots.forEach((pot, pi) =>
    pot.forEach((name, i) => {
      const n = String(name ?? '').trim();
      if (!n) {
        errors.push(`Torba ${pi + 1}: ${i + 1}. sıradaki takım adı boş.`);
        return;
      }
      const k = n.toLocaleUpperCase('tr');
      if (seen.has(k)) errors.push(`"${n}" birden fazla kez yazılmış.`);
      seen.add(k);
    }),
  );
  const { own, cross } = cfg;
  if (!Number.isInteger(own) || own < 0 || own > M - 1)
    errors.push(`Kendi torbasından rakip sayısı 0 ile ${M - 1} arasında olmalı.`);
  if (!Number.isInteger(cross) || cross < 0 || cross > M)
    errors.push(`Diğer torbalardan rakip sayısı 0 ile ${M} arasında olmalı.`);
  if ((M * own) % 2 !== 0)
    errors.push(`Torbada ${M} takım varken herkesin kendi torbasından ${own} rakibi olamaz (tek sayı).`);
  if (own + (pots.length - 1) * cross < 1) errors.push('Her takım en az 1 maç yapmalı.');
  return errors;
}

function maxFlow(cap, s, t) {
  const n = cap.length;
  let flow = 0;
  for (;;) {
    const prev = new Array(n).fill(-1);
    prev[s] = s;
    const queue = [s];
    while (queue.length && prev[t] < 0) {
      const u = queue.shift();
      for (let v = 0; v < n; v++) {
        if (prev[v] < 0 && cap[u][v] > 0) {
          prev[v] = u;
          queue.push(v);
        }
      }
    }
    if (prev[t] < 0) return flow;
    let f = Infinity;
    for (let v = t; v !== s; v = prev[v]) f = Math.min(f, cap[prev[v]][v]);
    for (let v = t; v !== s; v = prev[v]) {
      cap[prev[v]][v] -= f;
      cap[v][prev[v]] += f;
    }
    flow += f;
  }
}

export class Draw {
  constructor(cfg, rng = secureRandom) {
    this.rng = rng;
    this.own = cfg.own;
    this.cross = cfg.cross;
    this.P = cfg.pots.length;
    this.M = cfg.pots[0].length;
    this.teams = [];
    this.potTeams = cfg.pots.map((pot, p) =>
      pot.map((name, index) => {
        const id = this.teams.length;
        this.teams.push({ id, name: String(name).trim(), pot: p, index });
        return id;
      }),
    );
    this.adj = this.teams.map(() => new Set());
    this.cnt = this.teams.map(() => new Array(this.P).fill(0));
    this.edges = [];
    this.mainDone = new Set(); // torbadan "ana takım" olarak çekilmiş takımlar
    this.current = null; // rakipleri çekilmekte olan takım
  }

  get perTeam() {
    return this.own + (this.P - 1) * this.cross;
  }

  req(t, q) {
    return this.teams[t].pot === q ? this.own : this.cross;
  }

  need(t, q) {
    return this.req(t, q) - this.cnt[t][q];
  }

  remaining(t) {
    let s = 0;
    for (let q = 0; q < this.P; q++) s += this.need(t, q);
    return s;
  }

  addEdge(a, b) {
    this.adj[a].add(b);
    this.adj[b].add(a);
    this.cnt[a][this.teams[b].pot]++;
    this.cnt[b][this.teams[a].pot]++;
  }

  removeEdge(a, b) {
    this.adj[a].delete(b);
    this.adj[b].delete(a);
    this.cnt[a][this.teams[b].pot]--;
    this.cnt[b][this.teams[a].pot]--;
  }

  /** (p, q) parçası mevcut eşleşmelerle hâlâ tamamlanabilir mi? */
  feasible(p, q) {
    if (p === q) {
      const verts = this.potTeams[p];
      const res = verts.map((v) => this.need(v, p));
      if (res.some((r) => r < 0)) return false;
      const total = sum(res);
      if (total % 2) return false;
      const cand = [];
      for (let i = 0; i < verts.length; i++)
        for (let j = i + 1; j < verts.length; j++)
          if (res[i] > 0 && res[j] > 0 && !this.adj[verts[i]].has(verts[j])) cand.push([i, j]);
      const rec = (k, left) => {
        if (left === 0) return true;
        if ((cand.length - k) * 2 < left) return false;
        const [i, j] = cand[k];
        if (res[i] > 0 && res[j] > 0) {
          res[i]--;
          res[j]--;
          const ok = rec(k + 1, left - 2);
          res[i]++;
          res[j]++;
          if (ok) return true;
        }
        return rec(k + 1, left);
      };
      return rec(0, total);
    }
    const L = this.potTeams[p];
    const R = this.potTeams[q];
    const resL = L.map((v) => this.need(v, q));
    const resR = R.map((v) => this.need(v, p));
    if (resL.some((r) => r < 0) || resR.some((r) => r < 0)) return false;
    const total = sum(resL);
    if (total !== sum(resR)) return false;
    if (total === 0) return true;
    const n = L.length + R.length + 2;
    const s = 0;
    const t = n - 1;
    const cap = Array.from({ length: n }, () => new Array(n).fill(0));
    L.forEach((v, i) => {
      cap[s][1 + i] = resL[i];
      R.forEach((u, j) => {
        if (!this.adj[v].has(u)) cap[1 + i][1 + L.length + j] = 1;
      });
    });
    R.forEach((u, j) => {
      cap[1 + L.length + j][t] = resR[j];
    });
    return maxFlow(cap, s, t) === total;
  }

  /** `t` takımı için q torbasından çekilebilecek (kurayı kilitlemeyen) rakipler. */
  validOpponents(t, q) {
    const p = this.teams[t].pot;
    if (this.need(t, q) <= 0) return [];
    return this.potTeams[q].filter((c) => {
      if (c === t || this.adj[t].has(c) || this.need(c, p) <= 0) return false;
      this.addEdge(t, c);
      const ok = this.feasible(p, q);
      this.removeEdge(t, c);
      return ok;
    });
  }

  /**
   * Sıradaki çekilişin ne olacağını söyler (rastgelelik kullanmaz, durumu değiştirmez).
   *  { type:'main', pot, candidates }        → p torbasından takım çekilecek
   *  { type:'opp', team, pot, candidates }   → `team` için q torbasından rakip çekilecek
   *  null                                    → kura bitti
   */
  peek() {
    const t = this.current;
    if (t !== null && this.remaining(t) > 0) {
      for (let q = 0; q < this.P; q++) {
        if (this.need(t, q) > 0) return { type: 'opp', team: t, pot: q, candidates: this.validOpponents(t, q) };
      }
    }
    for (let p = 0; p < this.P; p++) {
      const pool = this.potTeams[p].filter((x) => !this.mainDone.has(x) && this.remaining(x) > 0);
      if (pool.length) return { type: 'main', pot: p, candidates: pool };
    }
    return null;
  }

  /**
   * Tek bir top çeker (rastgelelik bu anda kullanılır) ve adımı döndürür; kura bittiyse null.
   *  { type:'main', team, pot, candidates, count, existing }
   *  { type:'opp',  team, opp, pot, candidates, count }
   */
  next() {
    const pk = this.peek();
    if (!pk) return null;
    const cands = pk.candidates;
    if (!cands.length) throw new Error('Kura çıkmaza girdi — bu olmamalıydı.');
    if (pk.type === 'main') {
      const team = pick(cands, this.rng);
      this.mainDone.add(team);
      this.current = team;
      return { type: 'main', team, pot: pk.pot, candidates: cands, count: cands.length, existing: [...this.adj[team]] };
    }
    const opp = pick(cands, this.rng);
    this.addEdge(pk.team, opp);
    this.edges.push([pk.team, opp]);
    return { type: 'opp', team: pk.team, opp, pot: pk.pot, candidates: cands, count: cands.length };
  }

  /** Tüm kurayı tek seferde çeker (testler ve "Bitir" için). */
  run() {
    const steps = [];
    for (let st = this.next(); st; st = this.next()) steps.push(st);
    return steps;
  }

  isComplete() {
    return this.teams.every((t) => this.remaining(t.id) === 0);
  }
}

/* ------------------------------------------------------------------ */
/* Fikstür: haftalar + (isteğe bağlı) ev sahibi / deplasman            */
/* ------------------------------------------------------------------ */

/** Varsayılan yapıda (own ≤ 1, cross = 1, çift sayıda torba) temiz hafta düzeni:
 *  1 hafta torba içi + torba çiftleri (round-robin) → her takım her hafta 1 maç. */
function structuredWeeks(draw, edges, rng) {
  const { P, own, cross } = draw;
  if (cross !== 1 || own > 1) return null;
  if (P > 1 && P % 2 !== 0) return null;
  const round = new Map();
  const labels = [];
  if (own === 1) {
    for (let p = 0; p < P; p++) round.set(`${p}-${p}`, labels.length);
    labels.push('Torba içi');
  }
  if (P > 1) {
    const n = P;
    for (let r = 0; r < n - 1; r++) {
      const pairs = [[n - 1, r]];
      for (let k = 1; k < n / 2; k++) pairs.push([(r + k) % (n - 1), (r - k + n - 1) % (n - 1)]);
      for (const [a, b] of pairs) {
        round.set(`${a}-${b}`, labels.length);
        round.set(`${b}-${a}`, labels.length);
      }
      labels.push(
        pairs
          .map(([a, b]) => [Math.min(a, b), Math.max(a, b)])
          .sort((x, y) => x[0] - y[0])
          .map(([a, b]) => `T${a + 1}–T${b + 1}`)
          .join(' · '),
      );
    }
  }
  const order = shuffle([...labels.keys()], rng); // haftaların sırası rastgele
  const weekOf = edges.map(([a, b]) => order[round.get(`${draw.teams[a].pot}-${draw.teams[b].pot}`)]);
  const outLabels = [];
  labels.forEach((l, i) => (outLabels[order[i]] = l));
  return { weekOf, labels: outLabels };
}

/** Genel durum: kenar boyama (her renk = bir hafta). Bulunamazsa null. */
function colorEdges(N, edges, rng) {
  const deg = new Array(N).fill(0);
  edges.forEach(([a, b]) => {
    deg[a]++;
    deg[b]++;
  });
  const D = Math.max(0, ...deg);
  const used = Array.from({ length: N }, () => new Array(D).fill(false));
  const col = new Array(edges.length).fill(-1);
  const colors = shuffle([...Array(D).keys()], rng);
  let budget = 300000;
  const rec = (i) => {
    if (i === edges.length) return true;
    if (--budget < 0) return false;
    const [a, b] = edges[i];
    for (const c of colors) {
      if (used[a][c] || used[b][c]) continue;
      used[a][c] = used[b][c] = true;
      col[i] = c;
      if (rec(i + 1)) return true;
      used[a][c] = used[b][c] = false;
    }
    col[i] = -1;
    return false;
  };
  return rec(0) ? { weekOf: col, labels: null } : null;
}

/** Euler turu ile yönlendirme: her takım (derece çiftse) tam yarı ev, yarı deplasman. */
function eulerOrient(N, edges, rng) {
  const E = edges.map((e) => e.slice());
  const deg = new Array(N + 1).fill(0);
  E.forEach(([a, b]) => {
    deg[a]++;
    deg[b]++;
  });
  const real = E.length;
  for (let v = 0; v < N; v++) if (deg[v] % 2) E.push([v, N]); // tek dereceliler sahte düğüme
  const adj = Array.from({ length: N + 1 }, () => []);
  E.forEach(([a, b], i) => {
    adj[a].push(i);
    adj[b].push(i);
  });
  for (let v = 0; v <= N; v++) adj[v] = shuffle(adj[v], rng);
  const ptr = new Array(N + 1).fill(0);
  const used = new Array(E.length).fill(false);
  const out = new Array(E.length);
  const next = (v) => {
    while (ptr[v] < adj[v].length && used[adj[v][ptr[v]]]) ptr[v]++;
    return ptr[v] < adj[v].length ? adj[v][ptr[v]] : -1;
  };
  for (const s of shuffle([...Array(N + 1).keys()], rng)) {
    for (let e = next(s); e >= 0; e = next(s)) {
      let v = s;
      while (e >= 0) {
        used[e] = true;
        const [a, b] = E[e];
        const w = a === v ? b : a;
        out[e] = [v, w];
        v = w;
        e = next(v);
      }
    }
  }
  return out.slice(0, real);
}

export function buildFixture(draw, { homeAway = false, rng = secureRandom } = {}) {
  const N = draw.teams.length;
  const edges = draw.edges;
  const weeks = structuredWeeks(draw, edges, rng) || colorEdges(N, edges, rng);
  const orient = homeAway ? eulerOrient(N, edges, rng) : edges.map((e) => e.slice());
  return {
    homeAway,
    labels: weeks ? weeks.labels : null,
    weekCount: weeks ? Math.max(...weeks.weekOf) + 1 : 0,
    matches: edges.map((_, i) => ({ home: orient[i][0], away: orient[i][1], week: weeks ? weeks.weekOf[i] : -1 })),
  };
}

/* ------------------------------------------------------------------ */
/* Paylaşım linki                                                       */
/* ------------------------------------------------------------------ */

export function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShare(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Adımları kısa biçime çevirir: [[anaTakım, havuz, [[rakip, aday], ...]], ...] */
export function compactSteps(steps) {
  const out = [];
  for (const st of steps) {
    if (st.type === 'main') out.push([st.team, st.count, []]);
    else out[out.length - 1][2].push([st.opp, st.count]);
  }
  return out;
}

/** Kısa biçimden kurayı yeniden kurar ve doğrular. Geçersizse hata fırlatır.
 *  partial: true → yarım kalmış kurayı da kabul eder (kaldığı yerden devam için). */
export function replaySteps(cfg, compact, { partial = false } = {}) {
  const errs = validateConfig(cfg);
  if (errs.length) throw new Error(errs[0]);
  const d = new Draw(cfg, () => 0);
  const steps = [];
  const N = d.teams.length;
  const okId = (x) => Number.isInteger(x) && x >= 0 && x < N;
  for (const [main, pool, opps] of compact) {
    if (!okId(main) || d.mainDone.has(main) || d.remaining(main) <= 0) throw new Error('Geçersiz takım');
    d.mainDone.add(main);
    d.current = main;
    steps.push({ type: 'main', team: main, pot: d.teams[main].pot, candidates: [], count: pool, existing: [...d.adj[main]] });
    for (const [opp, n] of opps) {
      if (!okId(opp) || opp === main || d.adj[main].has(opp)) throw new Error('Geçersiz eşleşme');
      const q = d.teams[opp].pot;
      if (d.need(main, q) <= 0 || d.need(opp, d.teams[main].pot) <= 0) throw new Error('Kurala aykırı eşleşme');
      d.addEdge(main, opp);
      d.edges.push([main, opp]);
      steps.push({ type: 'opp', team: main, opp, pot: q, candidates: [], count: n });
    }
  }
  if (!partial && !d.isComplete()) throw new Error('Kura eksik');
  return { draw: d, steps };
}
