// App shell: tabs, profile, home screen, install prompt, offline support.
// Everything here works without the Python server; only coach.js and the game's "Find the rest" call /api.
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={
  get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}},
  set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}},
};
const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

// Is the Python server there? A plain web host can answer any address with this page, so only its own reply counts.
async function serverUp(){
  const stop=new AbortController(), timer=setTimeout(()=>stop.abort(),5000);
  try{return (await (await fetch('api/health',{signal:stop.signal,cache:'no-store'})).json()).ok===true;}
  catch{return false;}
  finally{clearTimeout(timer);}
}

let toastTimer;
function toast(text,action){
  clearTimeout(toastTimer);
  const [span,button]=$('toast').children;
  span.textContent=text; button.hidden=!action;
  if(action){button.textContent=action.label; button.onclick=action.run;}
  else toastTimer=setTimeout(()=>$('toast').hidden=true,5000);
  $('toast').hidden=false;
}

// ---------- the app wears the colour of today's hold (--day-0..6 in app.css)
// Tapping another day on Home picks its colour for every tab, until today's hold is tapped, the app is reopened or the day ends.
let pickedDay=null;
function wearDay(){
  const root=document.documentElement, day=pickedDay??new Date().getDay();
  if(+root.dataset.day!==day){root.dataset.day=day; week?.repaint();}
  document.querySelector('meta[name=theme-color]').content=Wall.css('--paint');
}
let openedOn=dayKey(new Date());
document.addEventListener('visibilitychange',()=>{   // left open overnight
  if(document.hidden||openedOn===dayKey(new Date())) return;
  openedOn=dayKey(new Date()); pickedDay=null; wearDay(); if(shownTab==='home') renderHome();
});

// ---------- tabs. Routes: #/home, #/train[/...], #/climb, #/progress.
// #/coach[/video|photo] still opens the old video and photo coach, but nothing links to it.
const TABS=['home','train','climb','progress','coach'];
let shownTab=null, week=null;   // week: the 3D wall on Home; stays null without WebGL and the flat drawing shows instead
function route(){
  const [tab,sub,id]=location.hash.replace(/^#\/?/,'').split('/');
  const name=TABS.includes(tab)?tab:'home';
  const lit=name==='train'&&(sub==='test'||sub==='entry'&&id!=='new')?'progress':name==='coach'?'climb':name;   // these open from Progress and go back there
  for(const t of TABS) $('view-'+t).hidden=t!==name;
  document.querySelectorAll('[data-tab]').forEach(a=>a.dataset.tab===lit?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('tab-blob').style.setProperty('--i',TABS.indexOf(lit));
  document.title=$('view-'+name).dataset.title+' · ClimbWise';
  wearDay();
  if(name==='train') showTraining();
  if(name==='home') renderHome();
  document.dispatchEvent(new CustomEvent('tabshow',{detail:{tab:name,sub,changed:name!==shownTab}}));
  if(name!==shownTab) scrollTo(0,0);
  shownTab=name;
}
addEventListener('hashchange',route);

// ---------- training plugs in here: window.Training (static/training/training.js)
// mount(el) once; optional summary(), activeDays() and mountHistory(el).
const trainingReady=new Promise(done=>{
  const css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'training/training.css'});
  const js=['data','demos','engine','training'].map(n=>Object.assign(document.createElement('script'),{src:`training/${n}.js`,async:false}));   // run in order
  for(const s of js) s.onerror=()=>done(null);
  js.at(-1).onload=()=>done(window.Training||null);
  document.head.append(css,...js);
});
let trainingMounted=false;
async function showTraining(){
  const training=await trainingReady;
  $('training-missing').hidden=!!training;
  if(!training) return;
  if(!trainingMounted){trainingMounted=true; training.mount($('training-root'));}
  $('training-root').dispatchEvent(new CustomEvent('viewshow'));
}
function askTraining(method,...args){   // a bug in training must not break the other tabs
  try{return window.Training?.[method]?.(...args);}catch(err){console.error(err);}
}

// ---------- profile
const profile=store.get('profile',{});
for(const id of ['height','ape']){
  if(profile[id]!=null) $(id).value=profile[id];
  $(id).onchange=()=>{
    if(!$(id).checkValidity()||$(id).value==='') $(id).value=$(id).defaultValue;
    profile[id]=$(id).value; store.set('profile',profile);
  };
}
$('open-profile').onclick=()=>$('profile').showModal();

// ---------- backup: everything the app saves on this phone, as one JSON file
$('backup').onclick=async()=>{
  const data={app:'climb',saved:new Date().toISOString(),items:{...localStorage},climbs:await Climbs.all()};
  const link=Object.assign(document.createElement('a'),{
    href:URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),
    download:`climb-backup-${dayKey(new Date())}.json`});
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
};
$('restore').onchange=async e=>{
  const f=e.target.files[0]; e.target.value='';
  if(!f) return;
  $('profile').close();
  let items, climbs;
  try{
    const data=JSON.parse(await f.text());
    items=Object.entries(data.app==='climb'&&data.items||{}).filter(([,v])=>typeof v==='string');
    climbs=data.climbs;   // backups from before the game don't have them: then the climbs here stay
  }catch{items=[];}
  if(!items.length){toast("That isn't a ClimbWise backup.");return;}
  toast('Replace what is saved on this phone with the backup?',{label:'Replace',run:async()=>{
    const before={...localStorage};
    try{localStorage.clear(); for(const [k,v] of items) localStorage.setItem(k,v); if(Array.isArray(climbs)) await Climbs.replaceAll(climbs); location.reload();}
    catch{localStorage.clear(); for(const k in before) localStorage.setItem(k,before[k]); toast("The backup didn't fit on this phone. Nothing changed.");}
  }});
};

// ---------- home: the week as a boulder problem, one hold per day
const HOLDS=[   // outlines for browsers without WebGL, Monday first
  'M-22 4C-24-10-8-16 6-14S26-4 22 6 4 15-8 14-21 12-22 4Z',
  'M-17-11C-6-19 14-14 18-3S9 16-4 15-20 10-21 1-20-9-17-11Z',
  'M-25-3C-20-13-2-11 9-10S27-3 24 5-2 11-12 10-28 5-25-3Z',
  'M-15-14C-3-20 15-13 17 0S8 18-5 16-19 6-19-3-18-12-15-14Z',
  'M-23 0C-19-14 0-13 11-12S26 0 21 8-3 12-13 12-25 8-23 0Z',
  'M-18-9C-9-18 11-17 18-6S13 14 0 15-19 11-21 2-20-7-18-9Z',
  'M-24 2C-23-12-6-17 7-16S28-7 24 6 6 17-9 15-24 11-24 2Z',
];
const SPOTS=[[36,142],[84,108],[130,134],[180,86],[228,110],[276,58],[322,34]];
const WEEK_3D=[[-.68,-.84,.21,1,.2],[-.46,-.30,.22,0,-.12],[.02,-.78,.21,2,.12],[.12,-.10,.21,3,.35],[.66,-.52,.23,4,-.1],[.62,.16,.22,5,.15],[.68,.80,.25,0,-.2]];
async function renderHome(){
  await trainingReady;
  const today=new Date(), monday=new Date(today); monday.setDate(today.getDate()-(today.getDay()+6)%7);
  const attempts=store.get('attempts',[]);
  const active=new Set([...attempts.map(a=>dayKey(new Date(a.when))),...projectDays(),...(askTraining('activeDays')||[])]);
  const days=HOLDS.map((_,i)=>{const d=new Date(monday); d.setDate(monday.getDate()+i);
    return {date:d,on:active.has(dayKey(d)),now:dayKey(d)===dayKey(today),tries:attempts.filter(a=>dayKey(new Date(a.when))===dayKey(d)).length+projectDays().filter(k=>k===dayKey(d)).length};});
  const count=days.filter(d=>d.on).length;
  $('week-n').textContent=count;
  $('week-count').textContent=`climbing day${count===1?'':'s'} this week`;
  $('week-days').innerHTML=days.map(({date,on,now})=>`<button type="button" class="${now?'now ':''}${on?'on':''}" aria-label="${esc(date.toLocaleDateString([],{weekday:'long'}))}, ${on?'climbed':'no climbing'}"><span>${esc(date.toLocaleDateString([],{weekday:'short'}))}</span></button>`).join('');
  const holds=WEEK_3D.map(([x,y,size,type,rot],i)=>({x,y,size,type,rot,color:Wall.css('--day-'+(i+1)%7),lit:days[i].on?1:0,now:days[i].now?1:0,delay:120+i*110}));
  if(week) week.set({holds}); else week=Wall.create($('week-3d'),{holds,area:$('week'),fit:true})||null;
  $('week-3d').hidden=!week; $('week-wall').toggleAttribute('hidden',!!week);
  if(!week) $('week-wall').innerHTML=days.map(({on,now},i)=>`<g transform="translate(${SPOTS[i]})"><path d="${HOLDS[i]}" fill="var(--day-${(i+1)%7})" fill-opacity="${on?1:.35}" stroke="#fff" stroke-width="${now?2.5:0}"/></g>`).join('');
  placeDays();
  [...$('week-days').children].forEach((b,i)=>b.onclick=()=>{
    week?.pop(i); pickedDay=days[i].now?null:(i+1)%7; wearDay();
    const {date,on,tries}=days[i], name=date.toLocaleDateString([],{weekday:'long'});
    $('week-count').textContent=name+': '+(tries?`${tries} ${tries>1?'tries':'try'} on your projects`:on?'trained':date>today?'still to come':'no climbing logged');
  });

  const next=askTraining('summary');
  if(next){
    $('home-training-title').textContent=next.title||'Training';
    $('home-training-detail').textContent=next.detail||'';
    if(/^#\/train/.test(next.href||'')) $('home-training').href=next.href;
  }
  renderTip(); renderReset(); renderHomeProject();
}

function renderTip(){
  const {title,minutes,url}=tipOfTheDay(), link=$('home-tip').querySelector('a');
  link.href=url; link.querySelector('b').textContent=title;
  link.querySelector('.muted').textContent='Paradigm Climbing on YouTube'+(minutes?`, ${minutes} min`:'');
}

function placeDays(){
  const box=$('week');
  [...$('week-days').children].forEach((b,i)=>{
    const [x,y]=week?week.toCss(WEEK_3D[i][0],WEEK_3D[i][1]-WEEK_3D[i][2]*.98):[SPOTS[i][0]/360*box.clientWidth,box.clientHeight-(190-SPOTS[i][1])/360*box.clientWidth];
    b.style.transform=`translate(${x}px,${y}px) translate(-50%,${week?-22:12}px)`;
  });
}
addEventListener('resize',placeDays);

// ---------- gym reset. Saved as 'gymReset': {date:'2027-01-08',weeks:4}, weeks 0 for a single date.
const dayFrom=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
function nextReset(){
  const saved=store.get('gymReset',null), [y,m,d]=(saved?.date||'').split('-').map(Number);
  if(!y||!m||!d) return null;
  const today=dayFrom(new Date(),0), step=7*saved.weeks; let date=new Date(y,m-1,d);
  while(step&&date<today) date=dayFrom(date,step);
  return {date,weeks:saved.weeks,left:Math.round((date-today)/864e5)};   // rounded: a day is 23 or 25 hours when the clocks change
}
// The day of the latest reset so far, today included, or null.
function lastReset(){
  const saved=store.get('gymReset',null), [y,m,d]=(saved?.date||'').split('-').map(Number); if(!y||!m||!d) return null;
  const today=dayFrom(new Date(),0), step=7*saved.weeks; let date=new Date(y,m-1,d); if(date>today) return null;
  while(step&&dayFrom(date,step)<=today) date=dayFrom(date,step);
  return dayKey(date);
}
function renderReset(){
  const r=nextReset(), day=r?.date.toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'});
  const chev='<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  let html;
  if(!r) html=`<span class="next"><span><b>When does your gym reset?</b><span class="muted">Count down to new problems</span></span>${chev}</span>`;
  else if(r.left<0) html=`<span class="next"><span><b>Set the next one</b><span class="muted">The last was ${esc(day)}</span></span>${chev}</span>`;
  else if(!r.left) html=`<span class="big">Reset day</span><span class="muted">New problems today${r.weeks?`. Next in ${r.weeks===1?'a week':r.weeks+' weeks'}`:''}</span>`;
  else html=`<span class="big"><b>${r.left}</b>day${r.left>1?'s':''} left</span>`
    +(r.left<=28?`<span class="days-left${r.left>14?' many':''}" aria-hidden="true">${Array.from({length:r.left},(_,i)=>`<i style="--d:${(new Date().getDay()+i)%7}"></i>`).join('')}</span>`:'')
    +`<span class="muted">${esc(day)}${r.weeks?`, every ${r.weeks===1?'week':r.weeks+' weeks'}`:''}</span>`;
  $('home-reset').innerHTML=`<h2 class="label">Gym reset</h2><button type="button" class="reset">${html}</button>`;
}
$('home-reset').onclick=e=>{
  if(!e.target.closest('.reset')) return;
  const r=nextReset(), form=$('reset-form');
  $('reset-date').min=dayKey(new Date());
  $('reset-date').value=r?.left>=0?dayKey(r.date):'';
  $('reset-weeks').value=r?.weeks||0;
  $('reset-remove').hidden=!r;
  form.returnValue=''; form.showModal();
};
$('reset-form').onclose=()=>{
  const how=$('reset-form').returnValue;
  if(how==='remove') localStorage.removeItem('gymReset');
  else if(how!=='save') return;
  else if(!store.set('gymReset',{date:$('reset-date').value,weeks:+$('reset-weeks').value})) toast("That couldn't be saved. The phone's storage is full.");
  renderReset();
};

// ---------- install to home screen
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const isIOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let installEvent=null;
function offerInstall(how){
  if(standalone||store.get('installHidden',false)) return;
  $('install-how').textContent=how; $('install').hidden=false;
}
if(isIOS) offerInstall('In Safari, tap Share, then Add to Home Screen. It opens full screen like any other app.');
addEventListener('beforeinstallprompt',e=>{
  e.preventDefault(); installEvent=e; $('install-go').hidden=false;
  offerInstall('It opens full screen like any other app, and training works without a connection.');
});
$('install-go').onclick=async()=>{installEvent.prompt(); await installEvent.userChoice; $('install').hidden=true;};
$('install-hide').onclick=()=>{store.set('installHidden',true); $('install').hidden=true;};

// ---------- offline copy. Needs https (or localhost); without it the app still runs online.
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').catch(err=>console.warn('No offline copy:',err));
  // A new version shows at once if nothing was touched yet. After that only the person reloads: a timer may be running.
  let touched=false;
  for(const type of ['pointerdown','keydown']) addEventListener(type,()=>touched=true,{once:true,capture:true});
  navigator.serviceWorker.addEventListener('message',e=>{
    if(e.data!=='updated') return;
    if(!touched) location.reload();
    else toast('A new version is ready.',{label:'Reload',run:()=>location.reload()});
  });
}
navigator.storage?.persist?.();
// coach.js calls route() once it is listening.
