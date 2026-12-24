// Run: node --test tests/share.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../static/game/share.js');

const photo = 'data:image/jpeg;base64,/9j/AAA=', head = 'data:image/png;base64,iVBORw0K';
const me = { head, skin: '#aa7755', shirt: '#112233' };
const climb = { id: 'x', name: 'Blue <b>"slab"</b> </script>', grade: 'V4', photo, aspect: 1.4, size: .3, made: '2026-12-01', best: { time: 31, height: 7, tries: 9 },
  holds: [{ x: .5, y: 1.2, r: .03, role: 'start', set: true }, { x: .4, y: .2, r: .03, role: 'finish', poly: [[.3, .1], [.5, .1], [.4, .3]] }], ghost: { d: Array(32).fill(100), time: 31.2, height: 7 } };
const send = (o = {}) => S.page(S.pack(climb, { name: 'Sam', me, ...o }), 'body{}', ['let a="</script>";']);

test('a climb survives the trip', () => {
  const w = S.read(send()); assert.equal(w.name, climb.name); assert.equal(w.photo, photo); assert.equal(w.holds.length, 2); assert.equal(w.rival.time, 31.2); assert.equal(w.rival.d.length, 32); assert.equal(w.rival.name, 'Sam');
});
test('your face and skin colour stay home unless you say so', () => {
  const text = send(); assert.ok(!text.includes(head)); assert.ok(!text.includes(me.skin)); assert.equal(S.read(text).rival.head, undefined);
  assert.equal(S.read(send({ face: true })).rival.head, head);
});
test('only the climb goes along: no id, dates or tries', () => {
  const text = send(); for (const s of ['2026-12-01', '"tries"', '"id"', '"made"']) assert.ok(!text.includes(s), s);
});
test('names cannot break out of the page', () => {
  const text = send({ name: '<img src=x onerror=1>' }); assert.ok(!text.includes('<img src=x')); assert.ok(!text.includes('<b>')); assert.equal((text.match(/<\/script>/g) || []).length, 3);
});
test('files that are not a climb are refused', () => {
  assert.equal(S.read('<html></html>'), null); const w = S.pack(climb, { name: 'Sam' });
  for (const bad of [null, { ...w, v: 2 }, { ...w, photo: 'https://example.com/a.jpg' }, { ...w, photo: 'data:image/svg+xml;base64,AA==' }, { ...w, holds: [] }, { ...w, holds: [{ x: 'a' }, {}] }, { ...w, aspect: NaN }]) assert.equal(S.clean(bad), null);
  const odd = S.clean({ ...w, rival: { name: 5, time: 'x', d: [1, 2], skin: 'red;', head: 'https://example.com' } });
  assert.deepEqual([odd.rival.name, odd.rival.time, odd.rival.d, odd.rival.head], ['Your friend', undefined, undefined, undefined]); assert.match(odd.rival.skin, /^#/);
});
test('the verdict says who was faster', () => {
  const r = { name: 'Sam', time: 31.2, height: 7 };
  assert.match(S.verdict(r, { topped: true, time: 30, height: 7 }), /You beat Sam by 1\.2 s/); assert.match(S.verdict(r, { topped: true, time: 40, height: 7 }), /Sam was 8\.8 s faster/); assert.match(S.verdict(r, { topped: false, height: 3 }), /3\.0 m\. Sam topped it in 0:31/);
  assert.equal(S.beaten(r, { time: 40 }), false); assert.equal(S.beaten(r, { time: 20 }), true); assert.equal(S.beaten({ name: 'Sam', height: 2 }, { time: 90 }), true);
});
