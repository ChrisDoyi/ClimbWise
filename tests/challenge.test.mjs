// Run: node --test tests/challenge.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../static/game/challenge.js');
const D = require('../static/training/data.js');

const MON = '2027-01-04', day = n => new Date(Date.UTC(2027, 0, 4 + n)).toISOString().slice(0, 10);
const state = (train, game) => ({ week: MON, train, game, reward: 'bag-bear', count: 0, done: false });
const log = (...l) => l.map(([n, cat, minutes = 30]) => ({ date: day(n), workoutId: 'w', cat, minutes }));

test('weeks run from Monday to Sunday', () => {
  for (let n = 0; n < 7; n++) assert.equal(C.monday(day(n)), MON);
  assert.equal(C.monday(day(7)), day(7)); assert.equal(C.daysLeft(MON), 7); assert.equal(C.daysLeft(day(6)), 1);
});
test('the challenge stays all week, changes on Monday, and gives the next gear you lack', () => {
  const a = C.week(null, [], MON); assert.equal(C.week(a, [], day(6)), a);
  const b = C.week(a, ['bag-bear'], day(7)); assert.notEqual(b.train, a.train); assert.notEqual(b.game, a.game); assert.equal(a.reward, 'bag-bear'); assert.equal(b.reward, 'shoes-lime');
  assert.equal(C.week(null, C.GEAR.map(g => g.id), MON).reward, null);
});
test('it never asks for more finger days than the stats count, and never of someone new to climbing', () => {
  assert.ok(C.TRAIN.find(t => t.id === 'fingers').n <= 2);
  for (let w = 0; w < 60; w++) assert.notEqual(C.week(null, [], day(w * 7), true).train, 'fingers');
  assert.ok(Array.from({ length: 6 }, (_, w) => C.week(null, [], day(w * 7)).train).includes('fingers'));
});
test('training counts days of this week, of the right kind and long enough', () => {
  const s = state('fingers', 'tops'), n = (...l) => C.trained(s, log(...l));
  assert.equal(n([0, 'fingers'], [0, 'fingers']), 1); assert.equal(n([0, 'fingers'], [2, 'fingers']), 2); assert.equal(n([0, 'fingers'], [2, 'fingers'], [4, 'fingers']), 2);
  assert.equal(n([-1, 'fingers'], [7, 'fingers'], [1, 'strength'], [2, 'fingers', 4]), 0);
  assert.equal(C.trained(s, null), 0);
  for (const t of C.TRAIN) for (const c of t.cats || []) assert.ok(D.categories[c], c);
});
test('a climbing session logged by hand is a training day but no strength workout', () => {
  const l = [{ date: day(1), cat: 'strength', minutes: 90 }];
  assert.equal(C.trained(state('any', 'tops'), l), 1); assert.equal(C.trained(state('power', 'tops'), l), 0);
});
test('climbs in the game count towards their goal, and both halves finish it', () => {
  let s = state('mobility', 'tops'); const l = log([0, 'mobility'], [3, 'mobility']);
  s = C.played(s, { topped: false, height: 5 }); assert.equal(s.count, 0);
  for (let i = 0; i < 3; i++) { assert.equal(C.complete(s, l), false); s = C.played(s, { topped: true, height: 7 }); }
  assert.ok(C.complete(s, l)); assert.equal(C.complete(s, []), false);
  assert.equal(C.played(state('any', 'clean'), { topped: true, slips: 1 }).count, 0); assert.equal(C.played(state('any', 'clean'), { topped: true, slips: 0 }).count, 1);
  assert.equal(C.played(state('any', 'metres'), { height: 7.5 }).count, 7.5); assert.equal(C.played(state('any', 'record'), { topped: true, record: true }).count, 1);
});
test('gear has unique ids and one of three places', () => {
  assert.equal(new Set(C.GEAR.map(g => g.id)).size, C.GEAR.length); for (const g of C.GEAR) assert.ok(['bag', 'shoes', 'shirt'].includes(g.slot) && g.id.startsWith(g.slot));
});
