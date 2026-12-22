// Run: node --test tests/training.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../static/training/data.js');
const E = require('../static/training/engine.js');

const byId = id => D.workouts.find(w => w.id === id);
const hang = { blocks: [{ name: 'Hang', sets: 2, reps: 2, work: 7, rest: 3, setRest: 60 }] };
const shape = steps => steps.map(s => s.type[0] + (s.secs ?? '')).join(' ');

test('every plan uses workouts that exist and has the right number of days', () => {
  for (const p of D.plans) for (const ph of p.phases) {
    assert.equal(ph.days.length, p.perWeek, p.name);
    for (const id of ph.days.flat()) assert.ok(byId(id), `${p.name}: ${id}`);
  }
});
test('every workout builds and every gap between sets has a rest', () => {
  for (const w of D.workouts) {
    assert.ok(D.categories[w.cat], w.id);
    assert.ok(E.minutes(w) >= 5, w.id);
    for (const b of w.blocks) { assert.ok(b.work || b.count, w.id); if (b.sets > 1) assert.ok(b.setRest > 0, w.id); }
  }
});
test('steps: rep rests, set rests, nothing after the last rep', () => {
  assert.equal(shape(E.buildSteps(hang, 5)), 'p5 w7 r3 w7 r60 w7 r3 w7');
});
test('easy weeks cut every main workout', () => {
  for (const id of ['max-hangs', 'steady-20', 'one-on-one-off', 'route-doubles']) assert.ok(E.minutes(E.scaled(byId(id), 0.5)) < E.minutes(byId(id)), id);
  assert.equal(byId('max-hangs').blocks[0].sets, 5);
});
test('clock does not drift with late ticks and catches up after the phone was locked', () => {
  const r = new E.Runner(E.buildSteps(hang, 5)); r.resume(0);
  for (let t = 0; t <= 15400; t += 130) r.tick(t);
  assert.equal(r.step.type, 'work'); assert.equal(r.endsAt, 22000);
  const ev = r.tick(30000);           // skipped the end of rep 2 while locked
  assert.equal(r.step.secs, 60); assert.equal(r.endsAt, 82000);
  assert.equal(ev.filter(e => e.type === 'enter').length, 1);
  const end = r.tick(1e6);
  assert.ok(r.finished); assert.equal(end.at(-1).type, 'done');
  assert.equal(r.activeMs, 99000);    // sleeping past the end adds nothing
});
test('pause, add time, back and skip', () => {
  const r = new E.Runner(E.buildSteps(hang, 5)); r.resume(0);
  r.pause(2000); r.tick(60000); assert.equal(r.remaining(60000), 3000);
  r.resume(60000); r.tick(63000); assert.equal(r.step.type, 'work');
  r.back(66000); assert.equal(r.remaining(66000), 7000); assert.equal(r.step.type, 'work');
  r.back(66500); assert.equal(r.step.type, 'prep');
  assert.equal(r.skip(67000).some(e => e.type === 'complete'), false);
  r.skip(67000); assert.equal(r.step.type, 'rest');
  r.addTime(15); assert.equal(r.remaining(67000), 18000);
});
test('jump goes to the rest before a step, shortened to the lead time', () => {
  const r = new E.Runner(E.buildSteps(hang, 5)); r.resume(0);
  r.jump(5, 1000, 10); assert.equal(r.i, 4); assert.equal(r.remaining(1000), 10000);
  r.tick(11000); assert.equal(r.i, 5); assert.equal(r.activeMs, 11000);
});
test('cues: 10 second warning in long rests, then 3 2 1', () => {
  const r = new E.Runner([{ type: 'rest', secs: 30 }, { type: 'work', secs: 5 }]); r.resume(0);
  const got = []; for (let t = 0; t < 30000; t += 100) got.push(...r.tick(t).map(e => e.n || e.type));
  assert.deepEqual(got, ['warn', 3, 2, 1]);
});
test('climbs count up, and pausing stops the count', () => {
  const r = new E.Runner([{ type: 'manual', count: 1, est: 30 }]); r.resume(0);
  r.pause(4000); assert.equal(r.elapsed(9000), 4000);
  r.resume(10000); assert.equal(r.elapsed(11000), 5000);
});
test('manual sets wait for a tap', () => {
  const r = new E.Runner(E.buildSteps(byId('weighted-pullups'), 5)); r.resume(0); r.tick(9e6);
  assert.equal(r.step.type, 'manual');
  assert.deepEqual(r.finishManual(9e6 + 1000).map(e => e.type), ['complete', 'enter']);
});
test('plan dates land on the chosen weekdays, from any start day, across a clock change', () => {
  const p = D.plans.find(x => x.id === 'boulder-strength'), s = E.schedule(p, '2027-02-18', [1, 4, 6]);
  assert.equal(s.length, 24); assert.equal(s[0].date, '2027-02-18');
  for (const x of s) assert.ok([1, 4, 6].includes(E.parseKey(x.date).getDay()));
  assert.deepEqual([...s].sort((a, b) => a.date < b.date ? -1 : 1).map(x => x.id), s.map(x => x.id));
  assert.equal(E.daysBetween('2027-03-01', '2027-03-31'), 30);
});
test('custom plan keeps workouts on their weekday and eases every fourth week', () => {
  const days = { 0: [], 1: ['max-hangs'], 2: [], 3: [], 4: ['hips'], 5: [], 6: [] };
  const p = E.customPlan({ id: 'x', name: 'x', weeks: 5, days, easyWeeks: true });
  const s = E.schedule(p, '2027-01-06', p.weekdays);   // a Wednesday
  assert.equal(s.length, 10); assert.deepEqual(s[0].workouts, ['hips']);
  for (const x of s) { assert.deepEqual(x.workouts, days[E.parseKey(x.date).getDay()]); assert.equal(x.scale, x.week === 4 ? 0.6 : 1); }
});
test('load suggestion, weekly totals and ramp warning', () => {
  assert.equal(E.suggestLoad(20, 70, 0.85), 6.5);
  assert.equal(E.suggestLoad(20, null, 0.85), null);
  const log = [['2027-01-02', 60], ['2027-01-09', 60], ['2027-01-16', 60], ['2027-01-23', 200]].map(([date, minutes]) => ({ date, minutes, effort: 5 }));
  assert.deepEqual(E.weekly(log, '2027-01-24', 4).map(w => w.minutes), [60, 60, 60, 200]);
  assert.ok(E.rampedUp(log, '2027-01-24'));
  assert.equal(E.rampedUp(log.slice(2), '2027-01-24'), false);
});
