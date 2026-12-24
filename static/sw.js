// Offline copy of the app. Pages open from the cache at once, so the app starts with no
// signal and with the computer off. Each launch then fetches the whole list in the background;
// the cache changes only if every file arrived, so versions never mix.
importScripts('training/demos.js');   // names every exercise animation
const CACHE='climb-shell-v1', DEMOS='climb-demos';
const FILES=[
  './','app.css','wall.js','tips.js','app.js','projects.js','coach.js',
  'game/game.css','game/engine.js','game/draw.js','game/holds.js','game/practice.js','game/stats.js','game/challenge.js','game/me.js','game/play.js','game/share.js','game/game.js','manifest.webmanifest','fonts/archivo.woff2','fonts/knewave.woff2',
  'icons/icon-180.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png',
  'wall/panel.webp','wall/panel-n.webp','wall/jug.webp','wall/sloper.webp','wall/crimp.webp',
  'wall/pinch.webp','wall/pocket.webp','wall/flake.webp','wall/chip.webp','wall/volume.webp',
  'wall/hold-0.webp','wall/hold-1.webp','wall/hold-2.webp','wall/hold-3.webp','wall/hold-4.webp','wall/hold-5.webp',
  'wall/paint.webp','wall/days.webp','wall/wood.webp','wall/rub.webp','wall/ring.webp','wall/tick.webp',
  'wall/tape-red.webp','wall/tape-blue.webp','wall/tape-yellow.webp','wall/tape-green.webp','wall/tape-pink.webp','wall/tape-orange.webp','wall/tape-purple.webp',
  'wall/tape-black.webp','wall/tape-label.webp',
  'wall/cut-jug.webp','wall/cut-crimp.webp','wall/cut-pinch.webp','wall/cut-pocket.webp','wall/cut-sloper.webp','wall/cut-chip.webp','wall/cut-flake.webp','wall/cut-volume.webp',
  'training/training.css','training/data.js','training/demos.js','training/engine.js','training/training.js',
];

const url=file=>new URL(file,self.registration.scope).href;

async function refresh(){
  const cache=await caches.open(CACHE);
  const fresh=await Promise.all(FILES.map(async file=>{
    const response=await fetch(url(file),{cache:'no-cache'});
    if(!response.ok) throw Error(`${file}: ${response.status}`);
    return [url(file),response];
  }));
  let changed=false;
  for(const [key,response] of fresh){
    const old=await cache.match(key);
    if(!old||!same(await old.arrayBuffer(),await response.clone().arrayBuffer())){
      changed=changed||!!old;
      await cache.put(key,response);
    }
  }
  return changed;
}
// Exercise animations are 5 MB, so they come after the app, one at a time, and only when they are new.
async function demos(){
  const list=(TrainingDemos.files||[]).map(f=>url('training/'+f)), cache=await caches.open(DEMOS), have=new Set((await cache.keys()).map(r=>r.url));
  for(const key of list){
    if(have.has(key)) continue;
    const response=await fetch(key);
    if(response.ok) await cache.put(key,response);
  }
  for(const key of have) if(!list.includes(key)) await cache.delete(key);
}
function same(a,b){
  if(a.byteLength!==b.byteLength) return false;
  const x=new Uint8Array(a), y=new Uint8Array(b);
  return x.every((v,i)=>v===y[i]);
}

self.addEventListener('install',e=>e.waitUntil(refresh().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('climb-shell-')&&key!==CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch',e=>{
  const {request}=e;
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope)||request.url.startsWith(url('api/'))) return;
  if(request.url.startsWith(url('training/demos/'))){
    e.respondWith(caches.open(DEMOS).then(c=>c.match(request.url)).then(hit=>hit||fetch(request)));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c=>c.match(request,{ignoreSearch:true})).then(hit=>hit||fetch(request)));
  if(request.mode==='navigate') e.waitUntil(refresh().then(async changed=>{
    if(!changed) return;
    for(const client of await self.clients.matchAll()) client.postMessage('updated');
  }).catch(()=>{}).then(demos).catch(()=>{}));   // offline: keep the copy we have
});
