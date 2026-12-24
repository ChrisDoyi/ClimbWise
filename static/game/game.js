// Climb tab: your climbs, marking the holds on a photo, and starting the game.
// Climbs are kept in IndexedDB, because photos would soon fill localStorage:
// {id,name,photo (JPEG data URL),aspect,size,holds:[{x,y,r,role,poly}],best:{time,height,tries},made,
// grade ('V4' or empty), ghost:{d,time,height} (your best run, see play.js), retired (the day it went to the collection), kept}.
// rival (the friend who sent it, see share.js).
// The practice wall has only {id:'practice',ghost}.
// x, y and r are in photo widths, y from the top. size is the climber's height, also in photo widths.
const Climbs=(()=>{
let db=null;
const open=()=>db||=new Promise((ok,no)=>{
  const r=indexedDB.open('climbwise',1); r.onupgradeneeded=()=>r.result.createObjectStore('climbs',{keyPath:'id'}); r.onsuccess=()=>ok(r.result); r.onerror=()=>{db=null; no(r.error);};
});
async function run(mode,work){
  const store=(await open()).transaction('climbs',mode).objectStore('climbs'), r=work(store);
  return new Promise((ok,no)=>{store.transaction.oncomplete=()=>ok(r?.result); store.transaction.onerror=store.transaction.onabort=()=>no(store.transaction.error);});
}
const all=async()=>{try{return await run('readonly',s=>s.getAll());}catch{return [];}};   // for the backup
const number=c=>+(/\d+/.exec(c.grade||'')?.[0]??-1);
const walls=async()=>(await all()).filter(c=>c.photo).sort((a,b)=>number(a)-number(b)||(a.made<b.made?1:-1));   // easiest first
const get=id=>run('readonly',s=>s.get(id));
const save=climb=>run('readwrite',s=>{s.put(climb);});
const remove=id=>run('readwrite',s=>{s.delete(id);});
const replaceAll=list=>run('readwrite',s=>{s.clear(); for(const c of list) if(c?.id) s.put(c);});

const loadImage=src=>new Promise((ok,no)=>{const i=new Image(); i.onload=()=>ok(i); i.onerror=()=>no(Error('unreadable')); i.src=src;});
const clock=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// ---------- your climber's stats, from the training log
const inApp=()=>!!$('view-train');   // the game on its own has no training
const stats=()=>inApp()?Stats.from(store.get('training.v1',{})?.log,dayKey(new Date())):Stats.from([]);
function showStats(){
  if(!inApp()) return;
  const now=stats(), seen=store.get('statsSeen',{}); $('climb-stats').hidden=false;
  $('climb-stats').innerHTML=`<h2 class="label">Your climber</h2><div class="look" id="climb-look" hidden><canvas width="280" height="340" aria-label="Your climber"></canvas><div id="climb-wear"></div></div><p>Workouts you log make you stronger here.</p><ul class="climber-stats">${Stats.LIST.map(s=>{
    const v=now[s.id], lv=Stats.level(v), was=seen[s.id]||0, up=v>was+1e-6, old=Stats.level(was)===lv?Stats.into(was):0, full=Stats.into(v)*100;   // what is new since you last looked is orange
    return `<li><b>${s.name}</b><span class="muted">${s.does}</span><i role="img" aria-label="${Math.round(full)}% of level ${lv}"><u style="width:${full}%"></u>${up?`<u class="new" style="left:${old*100}%;width:${full-old*100}%"></u>`:''}</i><strong aria-label="Level ${lv}">${lv}</strong></li>`;}).join('')}</ul>
    <a class="btn secondary" href="#/train">Train</a>`;
  store.set('statsSeen',now); showLook().catch(console.error);
}
// After a workout: say what went up. The first time it only takes note of where you are.
function tellStats(tab){
  if(!inApp()) return;
  const now=stats(), told=store.get('statsTold',null); if(told?.feet) told.control=told.feet; store.set('statsTold',now); if(!told||tab==='climb') return;
  const up=Stats.LIST.filter(s=>now[s.id]>(told[s.id]||0)+1e-6), levels=up.filter(s=>Stats.level(now[s.id])>Stats.level(told[s.id]||0)); if(!up.length) return;
  const text=levels.length?`Level up! ${levels.map(s=>`${s.name} ${Stats.level(now[s.id])}`).join(', ')}`:`Your climber got stronger: ${up.map(s=>s.name).join(', ')}`;
  toast(text,{label:'See',run:()=>{$('toast').hidden=true; location.hash='#/climb';}});
  setTimeout(()=>{if($('toast').firstElementChild.textContent===text) $('toast').hidden=true;},8000);
}

// ---------- this week's challenge and what you wear
const gear=()=>{const g=store.get('gear',{}); return {own:g.own||[],wear:g.wear||{}};};
function challenge(){
  const now=Challenge.week(store.get('challenge',null),gear().own,dayKey(new Date()),store.get('training.v1',{})?.settings?.experience==='new'); store.set('challenge',now); return now;
}
// Done? Then the gear is yours, once.
function settleChallenge(){
  if(!inApp()) return;
  const c=challenge(); if(c.done||!Challenge.complete(c,store.get('training.v1',{})?.log)) return;
  store.set('challenge',{...c,done:true}); const g=gear(), won=Challenge.gear(c.reward);
  if(won&&!g.own.includes(won.id)) store.set('gear',{own:[...g.own,won.id],wear:{...g.wear,[won.slot]:won.id}});
  showChallenge(); showStats();
  const text=won?`Challenge done! You unlocked: ${won.name}`:'Challenge done!'; toast(text,{label:'See',run:()=>{$('toast').hidden=true; location.hash='#/climb'; $('climb-stats').scrollIntoView({behavior:'smooth'});}});
}
function showChallenge(){
  if(!inApp()) return;
  const c=challenge(), {train,game,reward}=Challenge.goal(c), left=Challenge.daysLeft(dayKey(new Date())), did=Challenge.trained(c,store.get('training.v1',{})?.log);
  const row=(t,n,href)=>`<li class="${n>=t.n-1e-9?'done':''}">${href?`<a href="${href}">${t.text}</a>`:`<span>${t.text}</span>`}<strong>${n>=t.n-1e-9?'Done':t.n>1?`${Math.floor(n)}/${t.n}`:''}</strong><i role="img" aria-label="${Math.round(n/t.n*100)}%"><u style="width:${n/t.n*100}%"></u></i></li>`;
  $('climb-week').hidden=false;
  $('climb-week').innerHTML=`<h2 class="label">This week</h2><ul class="goals">${row(train,did,'#/train')}${row(game,c.count)}</ul>
    <p class="prize">${c.done?(reward?`<b>${reward.name}</b> is yours.`:'All done.'):`${reward?`Unlocks <b>${reward.name}</b>. `:''}${left===1?'Last day':left+' days left'}`}</p>`;
}
const SLOTS={shirt:'Shirt',shoes:'Shoes',bag:'Chalk bag'};
async function showLook(){
  const me=await Me.get(), g=gear(), box=$('climb-look'); if(!box) return; box.hidden=!me; if(!me) return;
  $('climb-wear').innerHTML=Object.entries(SLOTS).map(([slot,name])=>{const mine=Challenge.GEAR.filter(x=>x.slot===slot&&g.own.includes(x.id)); if(!mine.length) return '';
    return `<label>${name}<select data-wear="${slot}"><option value="">Plain</option>${mine.map(x=>`<option value="${x.id}"${g.wear[slot]===x.id?' selected':''}>${esc(x.name.replace(/ (shirt|shoes|chalk bag)$/,''))}</option>`).join('')}</select></label>`;}).join('')||'<p class="muted">Finish a weekly challenge to unlock gear.</p>';
  await GameDraw.portrait(box.querySelector('canvas'),me,g.wear);
}
document.addEventListener('change',e=>{const slot=e.target.dataset?.wear; if(!slot) return; const g=gear(); store.set('gear',{...g,wear:{...g.wear,[slot]:e.target.value||undefined}}); showLook();});

// ---------- gym resets. When the countdown on Home runs out, the climbs from before it go to the collection. Nothing is deleted.
async function retireOld(){
  const reset=inApp()&&lastReset(); if(!reset) return;
  const old=(await walls()).filter(c=>!c.retired&&c.kept!==reset&&dayKey(new Date(c.made))<reset); if(!old.length) return;
  for(const c of old) await save({...c,retired:reset});
  showList();
  toast(`Your gym reset. ${old.length===1?'1 climb':old.length+' climbs'} moved to your collection.`,{label:'Undo',run:async()=>{
    $('toast').hidden=true; for(const c of old) await save({...await get(c.id),retired:undefined,kept:reset}); showList();}});
  setTimeout(()=>{if(/^Your gym reset/.test($('toast').firstElementChild.textContent)) $('toast').hidden=true;},15000);
}

// ---------- the list
const SEND='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8"/></svg>';
const PEN='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4"/></svg>';
async function showList(){
  Me.get().then(me=>{$('me-face').hidden=!me; if(me) $('me-face').firstChild.src=me.head;});
  const list=await walls(), practice=store.get('practiceBest',{}), now=list.filter(c=>!c.retired), old=list.filter(c=>c.retired).sort((a,b)=>a.retired<b.retired?1:-1);
  const row=(id,name,picture,best={},grade='',rival)=>`<li><button type="button" class="climb" data-play="${esc(id)}"><span class="shot"><img src="${esc(picture)}" alt=""></span><span><b>${esc(name)}</b>${grade?`<span class="chip">${esc(grade)}</span>`:''}
    <span class="muted">${best.time?'Best '+clock(best.time):best.height?`Got to ${best.height.toFixed(1)} m`:rival?'':'Not climbed yet'}${rival?` <span class="rival">${Share.beaten(rival,best)?'You beat '+esc(rival.name):esc(Share.goal(rival))}</span>`:''}</span></span></button>
    ${id==='practice'?'<span></span>':`<span class="tools">${inApp()?`<button type="button" class="edit" data-share="${esc(id)}" aria-label="Send ${esc(name)} to a friend">${SEND}</button>`:''}<button type="button" class="edit" data-edit="${esc(id)}" aria-label="Edit ${esc(name)}">${PEN}</button></span>`}</li>`;
  $('climb-list').innerHTML=now.map(c=>row(c.id,c.name,c.photo,c.best,c.grade,c.rival)).join('')+row('practice','Practice wall','wall/hold-0.webp',practice);
  const sent=old.filter(c=>c.best?.time).length; $('climb-old').hidden=!old.length;
  $('climb-old').innerHTML=old.length?`<h2 class="label">Collection</h2><p>${sent} of ${old.length} sent.</p><ul class="collection">${old.map(c=>`<li><button type="button" data-play="${esc(c.id)}"><span class="shot"><img src="${esc(c.photo)}" alt="">${c.best?.time?'<span class="sent-mark">Sent</span>':''}</span><b>${esc(c.name)}</b><span class="muted">${[c.grade,c.best?.time&&clock(c.best.time)].filter(Boolean).map(esc).join(', ')||'Not sent'}</span></button><button type="button" class="edit" data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${PEN}</button></li>`).join('')}</ul>`:'';
}

// ---------- play
let playing=null, away=false;   // away: another tab was opened while the climb was loading
async function play(id){
  if(playing) return;
  playing=true; away=false;
  try{
    const climb=id==='practice'?PracticeWall.climb:await get(id); if(!climb) return;
    const me=await Me.get()||await Me.ask(); if(!me||away) return;   // no climbing without a photo of you
    const saved=id==='practice'?await get(id).catch(()=>null):climb; let ghost=saved?.ghost;
    const style=getComputedStyle(document.documentElement);
    const image=id==='practice'?await PracticeWall.picture(style.getPropertyValue('--paint').trim()):await loadImage(climb.photo);
    const you=await GameDraw.person(me,inApp()?gear().wear:{}); await document.fonts?.load?.('20px Knewave').catch(()=>{});
    let other=climb.rival&&!Share.beaten(climb.rival,climb.best)?await Share.ghost(climb.rival):null;   // a friend to beat comes before your own best
    if(away) return;
    playing=GamePlay.play({climb,image,ghost:other||ghost&&{name:'Your best',run:ghost},you,stats:stats(),paint:style.getPropertyValue('--paint').trim(),onEnd:r=>{
      const best=(id==='practice'?store.get('practiceBest',null):climb.best)||{tries:0}, first=!best.tries&&r.topped;
      const record=r.topped&&!!best.time&&r.time<best.time, old={time:best.time,height:best.height};
      best.tries++; best.height=Math.max(best.height||0,r.height); if(r.topped) best.time=Math.min(best.time||Infinity,r.time);
      if(inApp()) store.set('challenge',Challenge.played(challenge(),{...r,record:!!ghost?.time&&r.time<ghost.time,photo:id!=='practice'&&Challenge.monday(dayKey(new Date(climb.made)))===Challenge.monday(dayKey(new Date()))}));
      // The ghost is your fastest top, or the highest you got until you top it.
      const better=r.topped?!ghost?.time||r.time<ghost.time:!ghost?.time&&r.height>(ghost?.height||0);
      if(better) ghost={d:r.run.d,height:r.height,...(r.topped&&{time:r.time})};
      if(id==='practice'){store.set('practiceBest',best); save({id,ghost}).catch(()=>{});} else{climb.best=best; get(id).then(now=>now&&save({...now,best,ghost})).catch(()=>{});}
      const note=climb.rival&&(other||!old.time)?Share.verdict(climb.rival,r):''; if(climb.rival&&Share.beaten(climb.rival,best)) other=null;
      return {...old,first,record,note,ghost:other||ghost&&{name:'Your best',run:ghost}};
    }});
    await playing.left;
  }catch(err){console.error(err); toast("That climb couldn't be opened.");}
  finally{playing=null; showList(); if(inApp()&&!$('view-climb').hidden){showChallenge(); settleChallenge();}}
}

// ---------- mark the holds
let draft=null, pixels=null, picked=null, finder=false;   // finder: a server is there to find the rest of a route
const svg=()=>$('mark-svg');
async function begin(photo,name='',grade=''){
  let image; try{image=await loadImage(photo);}catch{toast("That photo couldn't be opened. Try a JPEG.");return;}
  const k=Math.min(1,1500/Math.max(image.naturalWidth,image.naturalHeight)), c=document.createElement('canvas');
  c.width=Math.round(image.naturalWidth*k); c.height=Math.round(image.naturalHeight*k); c.getContext('2d').drawImage(image,0,0,c.width,c.height);
  edit({id:crypto.randomUUID?.()||String(Date.now()),name,grade,photo:c.toDataURL('image/jpeg',.8),aspect:c.height/c.width,size:0,holds:[],made:new Date().toISOString()});
}
async function edit(climb){
  draft=structuredClone(climb); pixels=null; $('mark-photo').src=draft.photo; $('mark-name').value=draft.name; $('mark-grade').value=draft.grade||''; $('mark-retire').hidden=!climb.holds.length; $('mark-retire').textContent=climb.retired?'Back on the wall':'Move to the collection';
  svg().setAttribute('viewBox',`0 0 100 ${100*draft.aspect}`); $('mark-delete').hidden=!climb.holds.length;
  $('climb-main').hidden=true; $('climb-mark').hidden=false; scrollTo(0,0); render();
  serverUp().then(up=>{finder=up; if(draft) render();});
  const image=await loadImage(draft.photo), c=document.createElement('canvas'); c.width=Math.min(700,image.naturalWidth); c.height=Math.round(c.width*draft.aspect);
  const g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(image,0,0,c.width,c.height); pixels=g.getImageData(0,0,c.width,c.height);
}
function closeMarker(){draft=null; $('climb-main').hidden=false; $('climb-mark').hidden=true; scrollTo(0,0); showList();}

// The first hold you tap is the start and the highest is the top, until you say otherwise.
function roles(){
  const hands=draft.holds.filter(h=>h.role!=='foot'); if(!hands.length) return;
  for(const h of hands) if(!h.set) h.role='hand';
  if(!hands.some(h=>h.role==='finish')&&hands.length>1){const top=hands.filter(h=>h.role!=='start').reduce((a,b)=>b.y<a.y?b:a); if(!top.set) top.role='finish';}
  if(!hands.some(h=>h.role==='start')) (hands.find(h=>!h.set)||hands[0]).role='start';
}
const autoSize=()=>draft.holds.length>1?Game.climberSize(draft.holds,draft.aspect):draft.aspect*.34;
function render(){
  roles(); const n=draft.holds.length, size=draft.size||autoSize(), start=draft.holds.find(h=>h.role==='start');
  const path=h=>h.poly?`<path class="hold ${h.role}" d="M${h.poly.map(p=>p.map(v=>(v*100).toFixed(2)).join(' ')).join('L')}Z"/>`:`<circle class="hold ${h.role}" cx="${h.x*100}" cy="${h.y*100}" r="${h.r*100}"/>`;
  const label={start:'Start',finish:'Top',foot:'Feet'};
  // the climber's size, standing by the start
  const u=size*100/175, x=Math.min(100-30*u,Math.max(30*u,(start?start.x*100:50)+(start&&start.x>.5?-55:55)*u)), y=Math.min(100*draft.aspect,start?start.y*100+130*u:100*draft.aspect);
  svg().innerHTML=draft.holds.map(h=>path(h)+(label[h.role]?`<text x="${h.x*100}" y="${(h.y-h.r)*100-2.5}">${label[h.role]}</text>`:'')).join('')
    +(n?`<g class="size" transform="translate(${x} ${y}) scale(${u})"><circle cy="-163" r="12"/><path d="M-20-146h40q8 0 8 9v52q0 6-6 6t-6-6v-42h-2v118q0 8-7 8t-6-8v-62h-2v62q0 8-7 8t-6-8v-118h-2v42q0 6-6 6t-6-6v-52q0-9 8-9z"/></g>`:'');
  $('mark-hint').textContent=!n?'Tap the start hold.':n===1?'Tap the other holds, up to the top one.':'Tap a hold again to change or remove it.';
  $('mark-find').hidden=n!==1||!finder; $('mark-more').hidden=n<2; $('mark-undo').hidden=!n; $('mark-go').disabled=n<2;
  $('mark-size').value=Math.round(size/draft.aspect*100);
}
function addHold(x,y){
  const found=pixels&&HoldFinder.outline(pixels,x*pixels.width,y*pixels.width);
  draft.holds.push({...(found||{x,y,r:.026}),role:'hand'});
}
$('mark-svg').onclick=e=>{
  const b=svg().getBoundingClientRect(), x=(e.clientX-b.left)/b.width, y=(e.clientY-b.top)/b.width, near=14/b.width;
  const hit=draft.holds.map(h=>[Math.hypot(h.x-x,h.y-y)-Math.max(h.r,near),h]).sort((p,q)=>p[0]-q[0])[0];
  if(hit&&hit[0]<0){picked=hit[1]; $('hold-kind').showModal(); return;}
  addHold(x,y); render();
};
$('hold-kind').onclose=()=>{
  const v=$('hold-kind').returnValue; $('hold-kind').returnValue=''; if(!draft||!picked||!v||v==='cancel') return;
  if(v==='remove') draft.holds.splice(draft.holds.indexOf(picked),1);
  else{
    if(v==='finish') for(const h of draft.holds) if(h.role==='finish') Object.assign(h,{role:'hand',set:false});
    if(v==='start'){const s=draft.holds.filter(h=>h.role==='start'); if(s.length>1) Object.assign(s[0],{role:'hand',set:true}); for(const h of s.slice(-1)) h.set=true;}
    Object.assign(picked,{role:v,set:true});
  }
  picked=null; render();
};
$('mark-undo').onclick=()=>{draft.holds.pop(); render();};
$('mark-size').oninput=e=>{draft.size=e.target.value/100*draft.aspect; render();};
// The computer can find the rest of the route from the first hold.
$('mark-find').onclick=async()=>{
  const b=$('mark-find'), mine=draft, first=draft.holds[0]; b.disabled=true; b.textContent='Looking…'; $('mark-photo').parentElement.classList.add('scanning');
  try{
    const f=new FormData(); f.append('image',await (await fetch(draft.photo)).blob(),'climb.jpg'); f.append('tap_x',first.x); f.append('tap_y',first.y/draft.aspect);
    const r=await fetch('api/analyze',{method:'POST',body:f,signal:AbortSignal.timeout(45000)}); if(!r.ok) throw Error(r.status);
    const d=await r.json(); if(draft!==mine) return;
    for(const h of d.candidates.filter(h=>h.included)){
      const poly=h.polygon.map(([x,y])=>[x/d.image_width,y/d.image_width]), xs=poly.map(p=>p[0]), ys=poly.map(p=>p[1]);
      const x=(Math.min(...xs)+Math.max(...xs))/2, y=(Math.min(...ys)+Math.max(...ys))/2, area=Math.abs(poly.reduce((s,p,i)=>{const q=poly[(i+1)%poly.length]; return s+p[0]*q[1]-q[0]*p[1];},0))/2;
      if(draft.holds.some(o=>Math.hypot(o.x-x,o.y-y)<Math.max(o.r,.02))) continue;
      const every=Math.ceil(poly.length/40); draft.holds.push({x,y,r:Math.max(.01,Math.sqrt(area/Math.PI)),poly:poly.filter((_,i)=>i%every===0).map(p=>p.map(v=>+v.toFixed(4))),role:'hand'});
    }
    toast(draft.holds.length>1?'Check the holds. Tap to add or remove.':'No other holds in that color. Tap them yourself.');
  }catch{toast("Couldn't find the rest. Tap the holds yourself.");}
  finally{b.disabled=false; b.textContent='Find the rest'; $('mark-photo').parentElement.classList.remove('scanning'); if(draft===mine) render();}
};
$('mark-back').onclick=closeMarker;
$('mark-delete').onclick=async()=>{
  const old=await get(draft.id); await remove(draft.id); closeMarker();
  if(old) toast('Climb deleted.',{label:'Undo',run:async()=>{await save(old); $('toast').hidden=true; showList();}});
};
$('mark-retire').onclick=async()=>{const c=await get(draft.id); if(c) await save({...c,retired:c.retired?undefined:dayKey(new Date()),kept:c.retired&&inApp()&&lastReset()||undefined}); closeMarker();};
$('mark-go').onclick=async()=>{
  draft.name=$('mark-name').value.trim()||'My climb'; draft.grade=$('mark-grade').value.trim(); draft.size=draft.size||autoSize();
  const old=await get(draft.id).catch(()=>null); if(old&&JSON.stringify([old.holds,old.size])!==JSON.stringify([draft.holds,draft.size])) draft.best=draft.ghost=draft.rival=undefined;   // a changed route starts over
  try{await save(draft);}catch{toast('This phone has no room left for another climb.');return;}
  const id=draft.id; closeMarker(); play(id);
};

// ---------- climbs from friends
$('climb-friend').onchange=async e=>{
  const f=e.target.files[0]; e.target.value=''; if(!f) return;
  const wall=f.size<3e7?Share.read(await f.text()):null; if(!wall){toast("That file isn't a climb.");return;}
  try{await save({id:crypto.randomUUID?.()||String(Date.now()),...wall,made:new Date().toISOString()});}catch{toast('This phone has no room left for another climb.');return;}
  await showList(); toast(`Added. ${Share.goal(wall.rival)}`);
};

// ---------- a new photo
async function pick(e){
  const f=e.target.files[0]; e.target.value=''; if(!f) return;
  const url=URL.createObjectURL(f);
  try{await loadImage(url); await begin(url);}
  catch{   // HEIC photos in Chrome: the computer can turn them into a JPEG
    try{const fd=new FormData(); fd.append('image',f); const r=await fetch('api/preview',{method:'POST',body:fd}); if(!r.ok) throw Error(); const jpg=URL.createObjectURL(await r.blob()); await begin(jpg); URL.revokeObjectURL(jpg);}
    catch{toast("That photo couldn't be opened. Try a JPEG.");}
  }finally{URL.revokeObjectURL(url);}
}
$('me-face').onclick=async()=>{await Me.ask(); showList(); showLook();};
$('climb-camera').onchange=pick; $('climb-file').onchange=pick;
// From a project: play its climb, or mark its photo the first time.
async function fromProject(p){
  const known=(await walls()).find(c=>c.name===p.name); location.hash='#/climb'; if(known) play(known.id); else begin(p.photo,p.name,p.grade);
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-play],[data-edit],[data-share]'); if(!b) return;
  if(b.dataset.share){const c=await get(b.dataset.share); if(c) Share.ask(c,await Me.get()); return;}
  if(b.dataset.play) play(b.dataset.play); else{const c=await get(b.dataset.edit); if(c) edit(c);}
});
document.addEventListener('click',e=>{if(e.target.closest?.('.t-player [data-act=rate]')) setTimeout(()=>{tellStats('train'); settleChallenge();},300);},true);   // a workout that ends on the page it started from
document.addEventListener('tabshow',e=>{tellStats(e.detail.tab); if(!playing) retireOld().catch(console.error); if(e.detail.tab==='climb'){showChallenge(); showStats(); if(!draft) showList();} settleChallenge(); if(e.detail.tab!=='climb'){away=true; Me.close(); playing?.close?.();}});
return {all,replaceAll,fromProject,play};
})();
