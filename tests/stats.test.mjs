// Run: node --test tests/stats.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Stats = require('../static/game/stats.js');
const Game = require('../static/game/engine.js');
const D = require('../static/training/data.js');

const day = n => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10);   // day 0 is a Monday
const workout = (n, cat, minutes = 30) => ({ id: String(n), date: day(n), workoutId: 'w', cat, minutes, parts: [{ id: 'w', cat, minutes }] });

test('an empty or broken log is a new climber', () => {
  for (const log of [[], null, undefined, 'x', [null, {}, { date: 'soon', cat: 'fingers', minutes: 30 }, { date: day(0), workoutId: 'w', cat: 'nope', minutes: 'x' }]])
    for (const s of Stats.LIST) { const v = Stats.from(log)[s.id]; assert.equal(v, 0); assert.equal(Stats.level(v), 1); }
});
test('each kind of training raises its own stat, and every kind but warm-ups raises one', () => {
  const up = cat => Stats.LIST.filter(s => Stats.from([workout(0, cat)])[s.id] > 0).map(s => s.id);
  assert.deepEqual(up('fingers'), ['fingers']); assert.deepEqual(up('strength'), ['power']); assert.deepEqual(up('endurance'), ['endurance']); assert.deepEqual(up('technique'), ['control']);
  for (const cat of Object.keys(D.categories)) assert.equal(up(cat).length > 0, cat !== 'warmup', cat);
});
test('a climbing session logged by hand raises everything', () => {
  const s = Stats.from([{ id: 'a', date: day(0), cat: 'strength', minutes: 90 }]);
  for (const x of Stats.LIST) assert.ok(s[x.id] > 0);
});
test('more workouts keep helping, by less and less, and rest costs nothing', () => {
  const at = n => Stats.from(Array.from({ length: n }, (_, i) => workout(i * 4, 'strength'))).power;
  assert.ok(at(1) > 0 && at(10) > at(5) && at(40) > at(20)); assert.ok(at(10) - at(5) > at(40) - at(35)); assert.ok(at(400) <= 1);
  assert.equal(Stats.from([workout(0, 'strength')], day(300)).power, at(1));
});
test('overdoing it earns nothing extra: long days, double days, and a third finger day in a week', () => {
  const f = (...l) => Stats.from(l).fingers;
  assert.equal(f(workout(0, 'fingers', 15)), f(workout(0, 'fingers', 180)));
  assert.equal(f(workout(0, 'fingers')), f(workout(0, 'fingers'), workout(0, 'fingers')));
  assert.equal(f(workout(0, 'fingers'), workout(2, 'fingers')), f(workout(0, 'fingers'), workout(2, 'fingers'), workout(4, 'fingers')));
  assert.ok(f(workout(0, 'fingers'), workout(2, 'fingers'), workout(7, 'fingers')) > f(workout(0, 'fingers'), workout(2, 'fingers')));
});
test('a workout dated in the future waits', () => assert.equal(Stats.from([workout(5, 'fingers')], day(4)).fingers, 0));
test('levels go from 1 to 10', () => {
  assert.equal(Stats.level(0), 1); assert.equal(Stats.level(.1), 2); assert.equal(Stats.level(.95), 10); assert.equal(Stats.level(1), 10);
  assert.ok(Math.abs(Stats.into(.25) - .5) < 1e-9); assert.equal(Stats.into(1), 1);
});

const holds = [{ x: -.2, y: 1.6, r: .08, role: 'start' }, { x: .2, y: 1.6, r: .08, role: 'start' }, { x: 0, y: 4, r: .08, role: 'finish' }, { x: -.2, y: .6, r: .05, role: 'foot' }, { x: .2, y: .6, r: .05, role: 'foot' }];
const game = stats => { const g = Game.create({ holds, water: false, bird: false, random: () => .5, stats }); g.press(0); g.press(1); return g; };
const until = (g, done) => { const t = g.time; while (!done() && g.time - t < 60) g.update(1 / 60); return g.time - t; };
test('fingers hang longer and endurance recovers faster', () => {
  const hang = stats => { const g = game(stats); g.release(1); return until(g, () => !g.limbs[0].grip); };
  assert.ok(hang() < 3); assert.ok(hang({ fingers: 1 }) > hang() * 1.15 && hang({ fingers: 1 }) < 4);
  const rest = stats => { const g = game(stats); g.limbs[0].pump = .1; g.limbs[0].tired = true; return until(g, () => g.limbs[0].pump > .8); };
  assert.ok(rest({ endurance: 1 }) < rest() * .8);
});
