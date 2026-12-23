// Run: node --test tests/game.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Game = require('../static/game/engine.js');
const HoldFinder = require('../static/game/holds.js');

const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
function wall(seed, top = 4.2) {
  const r = seeded(seed), holds = [{ x: -.2, y: 1.4, r: .08, role: 'start' }, { x: .2, y: 1.43, r: .08, role: 'start' }];
  let x = 0, y = 1.4, side = 1;
  while (y < top) { y += .28 + r() * .2; side = -side; x += (r() - .5) * .5; holds.push({ x: x + side * (.15 + r() * .2), y, r: .05 + r() * .05, role: 'hand' }); }
  holds.at(-1).role = 'finish';
  for (let k = 0; k < 3; k++) holds.push({ x: -.4 + k * .4, y: .45 + r() * .25, r: .05, role: 'foot' });
  return holds;
}
const run = (g, seconds) => { const events = []; for (let t = 0; t < seconds; t += 1 / 60) events.push(...g.update(1 / 60)); return events; };
// A patient player: one limb at a time, letting go of the button when the hold lights up.
function climb(g) {
  const order = [Game.RH, Game.RF, Game.LH, Game.LF];
  for (let i = 0; !g.over && g.time < 200; i++) {
    const l = order[i % 4], m = g.limbs[l];
    if (l < 2 && (!g.limbs[1 - l].grip || m.hold?.role === 'finish')) { run(g, .05); continue; }
    g.press(l);
    for (let k = 0; k < 90 && !m.ready && !g.over; k++) g.update(1 / 60);
    g.release(l); run(g, .17);
  }
  return g;
}
const finite = g => [...g.body, ...g.limbs].every(p => Number.isFinite(p.x) && Number.isFinite(p.y));

test('a patient player tops most walls, without pressing every button at once', () => {
  const results = Array.from({ length: 12 }, (_, i) => climb(Game.create({ holds: wall((i + 1) * 77), random: seeded(5) })).over);
  assert.ok(results.filter(r => r === 'top').length >= 9, results.join(' '));
});
test('hanging still is safe until the water comes', () => {
  const g = Game.create({ holds: wall(77), random: seeded(5), water: false, bird: false });
  g.press(Game.LF); g.release(Game.LF); run(g, 30);
  assert.equal(g.over, null); assert.ok(g.limbs[0].grip && g.limbs[1].grip); assert.ok(finite(g));
  const wet = Game.create({ holds: wall(77), random: seeded(5), bird: false });
  wet.press(Game.LF); wet.release(Game.LF); run(wet, 120);
  assert.equal(wet.over, 'water');
});
test('letting go with both hands ends in a fall', () => {
  const g = Game.create({ holds: wall(77), random: seeded(5) });
  g.press(Game.LH); g.press(Game.RH); g.aim(Game.LH, { x: -1, y: 0 }); g.aim(Game.RH, { x: 1, y: 0 });
  run(g, 4); assert.equal(g.over, 'fell'); assert.ok(finite(g));
});
test('nothing moves on before the first button, and the clock waits', () => {
  const g = Game.create({ holds: wall(77) }); run(g, 20);
  assert.equal(g.time, 0); assert.equal(g.over, null); assert.equal(g.limbs[0].pump, 1);
});
test('hands never take a hold marked for feet', () => {
  for (let s = 1; s < 6; s++) {
    const g = Game.create({ holds: wall(s * 31), random: seeded(s) });
    for (let i = 0; i < 40 && !g.over; i++) { const l = i % 2; g.press(l); g.aim(l, { x: 0, y: -1 }); run(g, .4); g.release(l); run(g, .2); assert.notEqual(g.limbs[l].hold?.role, 'foot'); }
  }
});
test('mashing every button never breaks the physics', () => {
  const r = seeded(9), g = Game.create({ holds: wall(154), random: r });
  for (let i = 0; i < 4000; i++) { const l = Math.floor(r() * 4); r() < .5 ? g.press(l) : g.release(l); if (r() < .3) g.aim(l, { x: r() * 2 - 1, y: r() * 2 - 1 }); g.update(1 / 60); }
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
