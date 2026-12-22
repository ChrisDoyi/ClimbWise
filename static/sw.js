// Offline copy of the app. Pages open from the cache at once, so the app starts with no
// signal and with the computer off. Each launch then fetches the whole list in the background;
// the cache changes only if every file arrived, so versions never mix.
const CACHE='climb-shell-v1';
const FILES=[
  './','app.css','wall.js','app.js','projects.js','coach.js','manifest.webmanifest','fonts/archivo.woff2',
  'icons/icon-180.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png',
  'wall/panel.webp','wall/panel-n.webp','wall/jug.webp','wall/sloper.webp','wall/crimp.webp',
  'wall/pinch.webp','wall/pocket.webp','wall/flake.webp','wall/chip.webp','wall/volume.webp',
  'wall/hold-0.webp','wall/hold-1.webp','wall/hold-2.webp','wall/hold-3.webp','wall/hold-4.webp','wall/hold-5.webp',
  'training/training.css','training/data.js','training/engine.js','training/training.js',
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
  e.respondWith(caches.open(CACHE).then(c=>c.match(request,{ignoreSearch:true})).then(hit=>hit||fetch(request)));
  if(request.mode==='navigate') e.waitUntil(refresh().then(async changed=>{
    if(!changed) return;
    for(const client of await self.clients.matchAll()) client.postMessage('updated');
  }).catch(()=>{}));   // offline: keep the copy we have
});
