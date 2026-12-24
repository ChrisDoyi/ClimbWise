import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {TIPS,tipOfTheDay}=createRequire(import.meta.url)('../static/tips.js');

test('every tip has a real-looking video id, once',()=>{
  for(const [id,title] of TIPS){assert.match(id,/^[\w-]{11}$/); assert.ok(title.length<=40,title);}
  assert.equal(new Set(TIPS.map(t=>t[0])).size,TIPS.length);
});
test('the tip stays the same all day and changes at midnight',()=>{
  const at=(d,h)=>tipOfTheDay(new Date(2027,2,d,h)).url;   // over the change to summer time on March 14
  for(let d=10;d<18;d++){assert.equal(at(d,0),at(d,23)); assert.notEqual(at(d,23),at(d+1,0));}
});
