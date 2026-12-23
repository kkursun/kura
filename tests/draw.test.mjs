// Çalıştır: node tests/draw.test.mjs
import assert from 'node:assert/strict';
import { Draw, buildFixture, seededRandom, validateConfig, compactSteps, replaySteps, encodeShare, decodeShare } from '../js/draw.js';
import { defaultConfig, chunk } from '../js/teams.js';

function check(cfg, runs, seed = 1, needWeeks = false) {
  const rng = seededRandom(seed);
  const pairCount = new Map();
  for (let r = 0; r < runs; r++) {
    const d = new Draw(cfg, rng);
    const steps = d.run();
    const k = d.perTeam;
    assert.equal(d.edges.length, (d.teams.length * k) / 2, 'toplam maç sayısı');
    for (const t of d.teams) {
      assert.equal(d.adj[t.id].size, k, `${t.name} ${k} maç yapmalı`);
      assert.ok(!d.adj[t.id].has(t.id), 'kendisiyle eşleşme olmaz');
      for (let q = 0; q < d.P; q++) {
        const n = [...d.adj[t.id]].filter((o) => d.teams[o].pot === q).length;
        assert.equal(n, d.req(t.id, q), `${t.name}: torba ${q + 1}'den ${d.req(t.id, q)} rakip`);
      }
    }
    // adım listesi ile kenarlar tutarlı mı + kısa biçimden yeniden kurulabiliyor mu
    const replay = replaySteps(cfg, decodeShare(encodeShare(compactSteps(steps))));
    assert.deepEqual(replay.draw.edges, d.edges);

    for (const ha of [false, true]) {
      const fx = buildFixture(d, { homeAway: ha, rng });
      if (needWeeks) assert.ok(fx.weekCount, 'fikstür haftalara bölünmeli');
      if (fx.weekCount) {
        assert.equal(fx.weekCount, k, 'hafta sayısı = maç sayısı');
        for (let w = 0; w < fx.weekCount; w++) {
          const seen = new Set();
          for (const m of fx.matches.filter((m) => m.week === w)) {
            assert.ok(!seen.has(m.home) && !seen.has(m.away), 'bir takım haftada bir maç');
            seen.add(m.home);
            seen.add(m.away);
          }
        }
      }
      if (ha) {
        const home = new Array(d.teams.length).fill(0);
        fx.matches.forEach((m) => home[m.home]++);
        home.forEach((h) => assert.ok(Math.abs(h - k / 2) <= 0.5, `ev sayısı dengeli (${h}/${k})`));
      }
    }
    for (const [a, b] of d.edges) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      pairCount.set(key, (pairCount.get(key) || 0) + 1);
    }
  }
  return pairCount;
}

// 0) Varsayılan: ilk 8 ve son 8 ayrı, her takım kendi grubundan 4 farklı rakip
const split = defaultConfig();
assert.deepEqual(validateConfig(split), []);
assert.deepEqual(split.pots.map((p) => p.length), [8, 8]);
const sc = check(split, 4000, 7, true);
let splitDev = 0;
for (let a = 0; a < 16; a++)
  for (let b = a + 1; b < 16; b++) {
    const p = (sc.get(`${a}-${b}`) || 0) / 4000;
    if (a < 8 !== b < 8) assert.equal(p, 0, 'gruplar arası maç olmaz');
    else splitDev = Math.max(splitDev, Math.abs(p - 4 / 7));
  }
console.log(`ilk 8 / son 8: 4000 kura OK, olasılık sapması en fazla ${(splitDev * 100).toFixed(2)} puan`);
assert.ok(splitDev < 0.035, 'eşleşme olasılıkları dengeli olmalı');

const base = { ...split, pots: chunk(split.pots.flat(), 4), own: 1, cross: 1 };
assert.deepEqual(validateConfig(base), []);

// 1) Eski 4 torbalı kural: binlerce kura, hepsi geçerli
const pc = check(base, 4000);
// Adillik: aynı torbadaki bir çift ~1/3, farklı torbadaki bir çift ~1/4 olasılıkla eşleşmeli
const d0 = new Draw(base);
let maxDev = 0;
for (let a = 0; a < 16; a++)
  for (let b = a + 1; b < 16; b++) {
    const same = d0.teams[a].pot === d0.teams[b].pot;
    const p = (pc.get(`${a}-${b}`) || 0) / 4000;
    maxDev = Math.max(maxDev, Math.abs(p - (same ? 1 / 3 : 1 / 4)));
  }
console.log(`4 torba kuralı: 4000 kura OK, olasılık sapması en fazla ${(maxDev * 100).toFixed(2)} puan`);
assert.ok(maxDev < 0.035, 'eşleşme olasılıkları dengeli olmalı');

// 2) Diğer kural kombinasyonları da çıkmaza girmemeli
for (const [own, cross] of [[0, 1], [2, 1], [3, 1], [1, 2], [0, 2], [3, 3], [2, 4], [1, 0], [0, 4]]) {
  const cfg = { ...base, own, cross };
  assert.deepEqual(validateConfig(cfg), [], `${own}/${cross} geçerli olmalı`);
  check(cfg, 300, own * 10 + cross);
  console.log(`kural own=${own} cross=${cross}: 300 kura OK`);
}

// 3) Hatalı ayarlar yakalanmalı
assert.ok(validateConfig({ ...base, own: 4 }).length);
assert.ok(validateConfig({ ...base, pots: [['A', 'B', 'C'], ['D', 'E', 'F']], own: 1 }).length, 'tek sayıda torba içi');
assert.ok(validateConfig({ ...base, pots: [['A', 'B'], ['a', 'C']] }).length, 'aynı isim');
console.log('tüm testler geçti ✔');
