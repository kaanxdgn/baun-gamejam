import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Criterion } from '@gj/shared';
import { rankGames } from '../src/jam/ranking';
import { buildTeams, type Person } from '../src/jam/team-builder';

const people = (p: number, d: number): Person[] => [...Array.from({ length: p }, (_, i) => ({ userId: `p${i}`, fullName: `P${i}`, category: 'programmer' as const })), ...Array.from({ length: d }, (_, i) => ({ userId: `d${i}`, fullName: `D${i}`, category: 'designer' as const }))];
const rules = { count: 8, programmers: 2, designers: 1 };

test('16 programcı ve 8 tasarımcı: her takımda 2 + 1, kimse açıkta veya iki takımda değil', () => {
  for (let i = 0; i < 50; i++) {
    const r = buildTeams(people(16, 8), rules, `tohum${i}`);
    assert.ok(r.ok);
    for (const t of r.teams) assert.deepEqual([t.members.filter((m) => m.category === 'programmer').length, t.members.filter((m) => m.category === 'designer').length], [2, 1]);
    assert.equal(new Set(r.teams.flatMap((t) => t.members.map((m) => m.userId))).size, 24);
  }
});
test('yetersiz tasarımcı veya programcı: eksik takım üretilmez, nedeni söylenir', () => {
  const r = buildTeams(people(16, 7), rules, 'x');
  assert.ok(!r.ok && /8 tasarımcı gerekiyor, 7 var/.test(r.message));
  assert.equal(buildTeams(people(15, 8), rules, 'x').ok, false);
  assert.equal(buildTeams([], rules, 'x').ok, false);
});
test('fazla kişiler dağıtılır, takım büyüklüğü en fazla 1 fark eder', () => {
  const r = buildTeams(people(19, 10), rules, 'x');
  assert.ok(r.ok && r.extras === 5);
  const sizes = r.teams.map((t) => t.members.length);
  assert.equal(Math.max(...sizes) - Math.min(...sizes), 1);
});
test('aynı tohum aynı sonucu, farklı tohum farklı sonucu verir; giriş sırası etkilemez', () => {
  const build = (seed: string, list = people(16, 8)) => JSON.stringify(buildTeams(list, rules, seed));
  assert.equal(build('a'), build('a', people(16, 8).reverse()));
  assert.notEqual(build('a'), build('b'));
});
test('dağıtım yansızdır: ilk kişi her takıma benzer sıklıkta düşer', () => {
  const hits = Array(8).fill(0);
  for (let i = 0; i < 4000; i++) { const r = buildTeams(people(16, 8), rules, `s${i}`); if (r.ok) hits[r.teams.findIndex((t) => t.members.some((m) => m.userId === 'p0'))]++; }
  assert.ok(hits.every((h) => h > 400 && h < 600), hits.join());
});

const criteria = [{ id: 'a', name: 'Oynanış', weight: 60 }, { id: 'b', name: 'Görsel', weight: 40 }] as Criterion[];
const game = (id: string, a: number, b: number) => ({ id, name: id, evaluations: [{ total: a * 60 + b * 40, parts: { a, b } }] });
test('eşitlikte ağırlığı yüksek kriter belirler, o da eşitse sıra paylaşılır', () => {
  const list = [game('x', 0.5, 0.75), game('y', 0.7, 0.45), game('z', 0.7, 0.45), game('w', 0.1, 0.1)];
  const r = rankGames(list, criteria, 'criteria');
  assert.deepEqual(r.map((g) => [g.id, g.rank]), [['y', 1], ['z', 1], ['x', 3], ['w', 4]]);
  assert.equal(r[0].note, 'Sırayı paylaşıyor');
  assert.match(r[2].note!, /Oynanış/);
  assert.equal(r[3].note, null);
  assert.deepEqual(rankGames(list, criteria, 'shared').map((g) => g.rank), [1, 1, 1, 4]);
});
