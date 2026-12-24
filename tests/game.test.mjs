// Run: node --test tests/game.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Game = require('../static/game/engine.js');
const HoldFinder = require('../static/game/holds.js');
const Practice = require('../static/game/practice.js');

const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
function wall(seed, top = 4.8) {
  const r = seeded(seed), holds = [{ x: -.2, y: 1.9, r: .08, role: 'start' }, { x: .2, y: 1.93, r: .08, role: 'start' }];
  let x = 0, y = 1.9, side = 1;
  while (y < top) { y += .26 + r() * .16; side = -side; x += (r() - .5) * .4; holds.push({ x: x + side * (.12 + r() * .16), y, r: .05 + r() * .05, role: 'hand' }); }
  holds.at(-1).role = 'finish';
  return holds;
}
const run = (g, seconds) => { const events = []; for (let t = 0; t < seconds; t += 1 / 60) events.push(...g.update(1 / 60)); return events; };
const start = g => { g.press(Game.LH); g.press(Game.RH); return g; };
// Hand over hand: let the arm that has to hold recover, let go, reach, pull in until it grips, then hang straight.
function climb(g, { rest = .75, late = .1, react = .12, always = false } = {}) {
  start(g); run(g, .3);
  for (let l = Game.RH; !g.over && g.time < 200; l = 1 - l) {
    for (const h of [0, 1]) if (!g.limbs[h].grip && !g.limbs[h].reach) { g.release(h); run(g, .05); g.press(h); }
    if (g.limbs[l].hold?.role === 'finish') l = 1 - l;
    const m = g.limbs[l], other = g.limbs[1 - l];
    for (let w = 0; other.pump < rest && w < 60 && m.grip && !g.over; w++) run(g, .1);
    if (always) g.pull(true);
    g.release(l); run(g, .12); g.press(l); run(g, late); g.pull(true);
    for (let k = 0; k < 120 && !m.grip && !g.over; k++) g.update(1 / 60);
    run(g, react); if (!always) g.pull(false);
    run(g, .15);
  }
  return g;
}
const finite = g => [...g.body, ...g.limbs].every(p => Number.isFinite(p.x) && Number.isFinite(p.y));

test('resting on straight arms tops most walls', () => {
  const results = Array.from({ length: 12 }, (_, i) => climb(Game.create({ holds: wall((i + 1) * 77), random: seeded(5) })).over);
  assert.ok(results.filter(r => r === 'top').length >= 10, results.join(' '));
});
test('the practice wall goes for a steady climber, with or without rests, and not for one who hangs around', () => {
  const c = Practice.climb, m = Game.TALL / c.size, holds = c.holds.map(h => ({ x: h.x * m, y: (c.aspect - h.y) * m, r: Math.max(.035, Math.min(.22, h.r * m)), role: h.role }));
  for (const seed of [31, 62, 93]) {
    assert.equal(climb(Game.create({ holds, random: seeded(seed) })).over, 'top');
    assert.equal(climb(Game.create({ holds, random: seeded(seed) }), { rest: 0, react: .3 }).over, 'top');
    const g = start(Game.create({ holds, random: seeded(seed) })); run(g, .3); g.release(Game.RH); run(g, 5); assert.equal(g.over, 'fell');
  }
});
const still = () => start(Game.create({ holds: wall(77), random: seeded(5), water: false, bird: false }));
test('one arm lasts three seconds, pulling or not, and longer with stronger fingers', () => {
  const last = (pull, stats) => { const g = start(Game.create({ holds: wall(77), random: seeded(5), water: false, bird: false, stats })), t = g.time; g.release(Game.RH); g.pull(pull); while (g.limbs[0].grip && g.time < 10) g.update(1 / 60); return g.time - t; };
  for (const pull of [false, true]) assert.ok(Math.abs(last(pull) - 3) < .1, `${last(pull)}`);
  assert.ok(last(false, { fingers: 1 }) > 3.6);
});
test('pulling brings the body up to the hands, and letting go lowers it again', () => {
  const g = still(); run(g, 1); const low = g.chest().y; g.pull(true); run(g, 1); assert.ok(g.chest().y > low + .3); g.pull(false); run(g, 1.5); assert.ok(g.chest().y < low + .08);
});
test('without pulling, the next hold up stays out of reach', () => {
  const g = still(), from = g.limbs[1].hold; g.release(Game.RH); g.press(Game.RH); run(g, 1.2); assert.ok(!g.limbs[1].grip || g.limbs[1].hold === from);
});
test('a new hold fills both arms up, and the hold you just let go of does not', () => {
  const g = still(), [arm, free] = g.limbs;
  const touch = hold => { const at = { x: .3, y: 1.5 }; Object.assign(hold, at); g.press(Game.RH); Object.assign(free, { ...at, px: at.x, py: at.y, target: { hold } }); g.update(1 / 60); assert.equal(free.hold, hold); };   // within reach of a hanging body
  g.release(Game.RH); run(g, 2); const low = arm.pump; assert.ok(low < .4);
  touch(free.last); assert.ok(arm.pump < low + .05);
  g.release(Game.RH); run(g, .3); touch(g.holds.find(h => h.role === 'hand')); assert.ok(arm.pump > .99 && free.pump > .99);
});
test('two hands on is a rest, and endurance slows the water', () => {
  const g = still(), arm = g.limbs[0]; arm.pump = .2; run(g, 2); assert.ok(arm.pump > .6);
  const water = endurance => { const w = start(Game.create({ holds: wall(77), random: seeded(5), bird: false, stats: { endurance } })), y = w.water.y; run(w, 20); return w.water.y - y; };
  assert.ok(water(1) < water(0) * .7);
});
test('a hand stays on only while its button is held, and the legs never hold anything', () => {
  const g = still(); run(g, 1); g.release(Game.LH); assert.equal(g.limbs[0].grip, null); assert.ok(g.limbs[1].grip); assert.ok(!g.limbs[2].grip && !g.limbs[3].grip);
});
test('hanging on with both hands is safe until the water comes', () => {
  const g = still(); run(g, 30);
  assert.equal(g.over, null); assert.ok(g.limbs[0].grip && g.limbs[1].grip); assert.ok(finite(g));
  const wet = start(Game.create({ holds: wall(77), random: seeded(5), bird: false })); run(wet, 120);
  assert.equal(wet.over, 'water');
});
test('letting go with both hands ends in a fall', () => {
  const g = start(Game.create({ holds: wall(77), random: seeded(5) }));
  g.release(Game.LH); g.release(Game.RH); run(g, 4); assert.equal(g.over, 'fell'); assert.ok(finite(g));
});
test('nothing moves on before both hands are held, and the clock waits', () => {
  const g = Game.create({ holds: wall(77) }); g.press(Game.LH); run(g, 20); g.release(Game.LH); g.press(Game.RH); run(g, 1);
  assert.equal(g.time, 0); assert.equal(g.over, null); assert.equal(g.limbs[0].pump, 1);
});
test('hands never take a hold marked for feet', () => {
  for (let s = 1; s < 6; s++) {
    const g = start(Game.create({ holds: [...wall(s * 31), { x: -.3, y: 1.6, r: .05, role: 'foot' }, { x: .3, y: 1.6, r: .05, role: 'foot' }], random: seeded(s) }));
    for (let i = 0; i < 40 && !g.over; i++) { const l = i % 2; g.release(l); g.press(l); g.aim(l, { x: 0, y: -1 }); run(g, .4); assert.notEqual(g.limbs[l].hold?.role, 'foot'); }
  }
});
test('mashing every button never breaks the physics', () => {
  const r = seeded(9), g = Game.create({ holds: wall(154), random: r });
  for (let i = 0; i < 4000; i++) { const l = Math.floor(r() * 2); g.pull(r() < .5); r() < .5 ? g.press(l) : g.release(l); if (r() < .3) g.aim(l, { x: r() * 2 - 1, y: r() * 2 - 1 }); g.update(1 / 60); }
  assert.ok(finite(g)); assert.ok(Math.abs(g.chest().x) < 20);
});
test('the climber is made tall enough for the biggest gap', () => {
  const holds = [{ x: .5, y: 1.2, r: .02, role: 'start' }, { x: .5, y: .9, r: .02, role: 'hand' }, { x: .5, y: .5, r: .02, role: 'finish' }];
  assert.ok(Math.abs(Game.bottleneck(holds) - .4) < 1e-9);
  assert.ok(.4 * Game.TALL / Game.climberSize(holds, 1.33) <= 1);
});
test('a tap outlines the hold and not the wall', () => {
  const W = 400, H = 400, data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const hold = ((x - 200) / 24) ** 2 + ((y - 180) / 12) ** 2 < 1; data.set(hold ? [200, 40, 40, 255] : [190, 185, 180, 255], (y * W + x) * 4); }
  const h = HoldFinder.outline({ data, width: W, height: H }, 210, 183);
  assert.ok(Math.abs(h.x - .5) < .01 && Math.abs(h.y - .45) < .01); assert.ok(h.r > .035 && h.r < .05); assert.equal(h.poly.length, 28);
  assert.equal(HoldFinder.outline({ data, width: W, height: H }, 50, 50), null);
});
