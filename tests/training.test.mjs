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

test('next weight: up only after a full, comfortable day', () => {
  const day = (date, kg, effort, sets, extra = {}) => ({ date, effort, workoutId: 'max-hangs', loads: Array.from({ length: sets }, (_, i) => ({ name: 'Hang', set: i + 1, of: 5, kg })), ...extra });
  const last = log => E.lastLoad(log, 'max-hangs', 'Hang');
  assert.equal(last([]), null);
  assert.equal(last([day('2026-01-01', 5, 5, 5), day('2026-01-05', 7.5, 8, 5)]).kg, 7.5);
  const next = (kg, effort, sets, date = '2026-01-05', hold) => E.nextLoad(last([day('2026-01-01', kg, effort, sets)]), 2.5, date, hold);
  assert.equal(next(5, 5, 5), 7.5);
  assert.equal(next(5, 5, 4), 5);          // a set was missed
  assert.equal(next(5, 8, 5), 5);          // hard
  assert.equal(next(5, 10, 5), 2.5);       // all out
  assert.equal(next(5, 5, 5, '2026-02-10'), 2.5);   // a long break
  assert.equal(next(5, 5, 5, '2026-01-05', true), 5);
  // inside a joined session the workout is on the set, not the entry
  const joined = { date: '2026-01-06', effort: 5, workoutId: 'session', loads: [{ w: 'max-hangs', name: 'Hang', set: 1, of: 1, kg: 10 }] };
  assert.equal(last([day('2026-01-01', 5, 5, 5), joined]).kg, 10);
  assert.equal(E.bestLoads([day('2026-01-01', 5, 5, 5), joined])['max-hangs|Hang'].kg, 10);
});

test('a shortened session keeps the warm-up and the main workout', () => {
  const total = ws => ws.reduce((t, w) => t + E.minutes(w), 0);
  const ws = ['warmup-full', 'long-hangs', 'push-balance'].map(id => D.workouts.find(w => w.id === id));
  const cut = E.shorten(ws, 30, total);
  assert.deepEqual(cut.map(w => w.id), ['warmup-full', 'long-hangs']);
  assert.ok(total(cut) <= 32);
  assert.ok(total(E.shorten(ws, 20, total)) < total(cut));
  assert.equal(E.shorten(ws, 500, total).length, 3);
});
test('every exercise in the built-in workouts has a demo, and its files are there', () => {
  const { existsSync } = require('node:fs'), files = f => existsSync(new URL('../static/training/' + f.split('?')[0], import.meta.url));
  require('../static/training/demos.js');
  const Demos = globalThis.TrainingDemos;
  for (const w of D.workouts) for (const b of w.blocks) {
    const d = Demos.find(b.name);
    assert.ok(d, `${w.name}: ${b.name}`);
    assert.ok(d.cues.length >= 2, b.name);
  }
  for (const [name, [loops]] of Object.entries(Demos.of)) for (const id of loops) assert.ok(Demos.versions[id], `${name}: ${id}`);
  for (const f of Demos.files) assert.ok(files(f), f);
  for (const [id, v] of Object.entries(Demos.versions)) {
    if (v.real) assert.equal(Demos.clips[id].length, 4, `${id}: a real clip needs its credit`);
    if (v.effort) for (const [muscle, , pts] of v.effort.rows) assert.ok(Math.max(...pts) >= 98, `${id}: ${muscle} never reaches its own peak`);
  }
  assert.equal(Demos.find('Something I made up'), null);
});
