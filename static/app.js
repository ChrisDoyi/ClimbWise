// App shell: tabs, profile, home screen, install prompt, offline support.
// Everything here works without the Python server; only coach.js calls /api.
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={
  get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}},
  set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}},
};
const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

let toastTimer;
function toast(text,action){
  clearTimeout(toastTimer);
  const [span,button]=$('toast').children;
  span.textContent=text; button.hidden=!action;
  if(action){button.textContent=action.label; button.onclick=action.run;}
  else toastTimer=setTimeout(()=>$('toast').hidden=true,5000);
  $('toast').hidden=false;
}

// ---------- tabs. Routes: #/home, #/train[/...], #/coach[/video|photo], #/progress
const TABS=['home','train','coach','progress'];
let shownTab=null;
function route(){
  const [tab,sub]=location.hash.replace(/^#\/?/,'').split('/');
  const name=TABS.includes(tab)?tab:'home';
  for(const t of TABS) $('view-'+t).hidden=t!==name;
  document.querySelectorAll('[data-tab]').forEach(a=>a.dataset.tab===name?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('tab-blob').style.setProperty('--i',TABS.indexOf(name));
  document.title=$('view-'+name).dataset.title+' · Climb';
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
  const js=['data','engine','training'].map(n=>Object.assign(document.createElement('script'),{src:`training/${n}.js`,async:false}));   // run in order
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
$('backup').onclick=()=>{
  const data={app:'climb',saved:new Date().toISOString(),items:{...localStorage}};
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
  let items;
  try{
    const data=JSON.parse(await f.text());
    items=Object.entries(data.app==='climb'&&data.items||{}).filter(([,v])=>typeof v==='string');
  }catch{items=[];}
  if(!items.length){toast("That isn't a Climb backup.");return;}
  toast('Replace what is saved on this phone with the backup?',{label:'Replace',run:()=>{
    const before={...localStorage};
    try{localStorage.clear(); for(const [k,v] of items) localStorage.setItem(k,v); location.reload();}
    catch{localStorage.clear(); for(const k in before) localStorage.setItem(k,before[k]); toast("The backup didn't fit on this phone. Nothing changed.");}
  }});
};

// ---------- home: the week as a boulder problem, one hold per day
const HOLDS=[
  ['M-22 4C-24-10-8-16 6-14S26-4 22 6 4 15-8 14-21 12-22 4Z','#ff6d52'],
  ['M-17-11C-6-19 14-14 18-3S9 16-4 15-20 10-21 1-20-9-17-11Z','#ffc62e'],
  ['M-25-3C-20-13-2-11 9-10S27-3 24 5-2 11-12 10-28 5-25-3Z','#1fc0ab'],
  ['M-15-14C-3-20 15-13 17 0S8 18-5 16-19 6-19-3-18-12-15-14Z','#ff6d52'],
  ['M-23 0C-19-14 0-13 11-12S26 0 21 8-3 12-13 12-25 8-23 0Z','#ffc62e'],
  ['M-18-9C-9-18 11-17 18-6S13 14 0 15-19 11-21 2-20-7-18-9Z','#1fc0ab'],
  ['M-24 2C-23-12-6-17 7-16S28-7 24 6 6 17-9 15-24 11-24 2Z','#ff6d52'],
];
const SPOTS=[[36,142],[84,108],[130,134],[180,86],[228,110],[276,58],[322,34]];
const WEEK_3D=[[-.68,-.84,.21,1,.2],[-.46,-.30,.22,0,-.12],[.02,-.78,.21,2,.12],[.12,-.10,.21,3,.35],[.66,-.52,.23,4,-.1],[.62,.16,.22,5,.15],[.68,.80,.25,0,-.2]];
let week=null;   // the 3D wall; stays null without WebGL and the flat drawing shows instead
async function renderHome(){
  await trainingReady;
  const today=new Date(), monday=new Date(today); monday.setDate(today.getDate()-(today.getDay()+6)%7);
  const attempts=store.get('attempts',[]);
  const active=new Set([...attempts.map(a=>dayKey(new Date(a.when))),...(askTraining('activeDays')||[])]);
  const days=HOLDS.map((_,i)=>{const d=new Date(monday); d.setDate(monday.getDate()+i);
    return {date:d,on:active.has(dayKey(d)),now:dayKey(d)===dayKey(today),tries:attempts.filter(a=>dayKey(new Date(a.when))===dayKey(d)).length};});
  const count=days.filter(d=>d.on).length;
  $('week-n').textContent=count;
  $('week-count').textContent=`climbing day${count===1?'':'s'} this week`;
  $('week-days').innerHTML=days.map(({date,on,now})=>`<button type="button" class="${now?'now ':''}${on?'on':''}" aria-label="${esc(date.toLocaleDateString([],{weekday:'long'}))}, ${on?'climbed':'no climbing'}"><span>${esc(date.toLocaleDateString([],{weekday:'short'}))}</span></button>`).join('');
  const holds=WEEK_3D.map(([x,y,size,type,rot],i)=>({x,y,size,type,rot,color:HOLDS[i][1],lit:days[i].on?1:0,now:days[i].now?1:0,delay:120+i*110}));
  if(week) week.set({holds}); else week=window.Wall?.create($('week-3d'),{holds,area:$('week'),fit:true})||null;
  $('week-3d').hidden=!week; $('week-wall').toggleAttribute('hidden',!!week);
  if(!week) $('week-wall').innerHTML=days.map(({on,now},i)=>`<g transform="translate(${SPOTS[i]})"><path d="${HOLDS[i][0]}" fill="${on?HOLDS[i][1]:'#fff2'}" stroke="#fff" stroke-width="${now?2.5:0}"/></g>`).join('');
  placeDays();
  [...$('week-days').children].forEach((b,i)=>b.onclick=()=>{
    week?.pop(i);
    const {date,on,tries}=days[i], name=date.toLocaleDateString([],{weekday:'long'});
    $('week-count').textContent=name+': '+(tries?`${tries} attempt${tries>1?'s':''} checked`:on?'trained':date>today?'still to come':'no climbing logged');
  });

  const next=askTraining('summary');
  if(next){
    $('home-training-title').textContent=next.title||'Training';
    $('home-training-detail').textContent=next.detail||'';
    if(/^#\/train/.test(next.href||'')) $('home-training').href=next.href;
  }
  const last=attempts.at(-1), fix=last?.verdict?.key_mistake;
  $('home-last').innerHTML=!last?'':`<h2 class="section">Last attempt</h2><a class="card last" href="#/progress" style="text-decoration:none">`+
    (last.thumb?`<img src="${esc(last.thumb)}" alt="">`:'<span class="ph"></span>')+
    `<span><b>${esc(last.problem)}</b><br><span class="muted">${last.verdict?.topped?'Sent':'Reached '+esc(last.verdict?.reached)}</span>`+
    (fix?`<br>Work on: ${esc(fix.title)}`:'')+'</span></a>';
}

function placeDays(){
  const box=$('week');
  [...$('week-days').children].forEach((b,i)=>{
    const [x,y]=week?week.toCss(WEEK_3D[i][0],WEEK_3D[i][1]-WEEK_3D[i][2]*.98):[SPOTS[i][0]/360*box.clientWidth,box.clientHeight-(190-SPOTS[i][1])/360*box.clientWidth];
    b.style.transform=`translate(${x}px,${y}px) translate(-50%,${week?-22:12}px)`;
  });
}
addEventListener('resize',placeDays);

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
