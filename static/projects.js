// Projects: the climbs you are working on. Works without the computer.
// Saved in localStorage 'projects': [{name,grade,note,photo,tries:[ISO dates],sent:ISO|null,made:ISO}].
// Video attempts (coach.js, 'attempts') join the project with the same name and count as tries.
const loadProjects=()=>{const list=store.get('projects',[]); return Array.isArray(list)?list:[];};
const projectDays=()=>loadProjects().flatMap(p=>p.tries.map(t=>dayKey(new Date(t))));
const plural=(n,one,many=one+'s')=>`${n} ${n===1?one:many}`;
const shortDate=w=>new Date(w).toLocaleDateString([],{month:'short',day:'numeric'});

function allProjects(){
  const byName=new Map();
  const at=name=>byName.get(name)||byName.set(name,{name,grade:'',note:'',photo:'',tries:[],sent:null,made:'',videos:[]}).get(name);
  for(const p of loadProjects()) Object.assign(at(p.name),p);
  for(const a of loadHistory()) at(a.problem).videos.push(a);
  return [...byName.values()].map(p=>{
    const topped=p.videos.find(a=>a.verdict?.topped), times=[...p.tries,...p.videos.map(a=>a.when)].sort();
    return {...p,times,sent:p.sent||topped?.when||null,days:new Set(times.map(t=>dayKey(new Date(t)))).size,
      last:times.at(-1)||p.made,picture:p.photo||p.videos.findLast(a=>a.thumb)?.thumb||''};
  }).sort((a,b)=>a.last<b.last?1:-1);
}
const findProject=name=>allProjects().find(p=>p.name===name);
const projectLink=name=>'#/progress/'+encodeURIComponent(name);

function saveProjects(list){
  if(store.set('projects',list)) return true;
  toast('This phone has no room left for the app. Remove a photo or an old project first.');
  return false;
}
// Change one project; a problem known only from videos becomes a saved project here.
function changeProject(name,change){
  const list=loadProjects(); let p=list.find(q=>q.name===name);
  if(!p) list.push(p={name,grade:'',note:'',photo:'',tries:[],sent:null,made:new Date().toISOString()});
  change(p);
  return saveProjects(list);
}
function undoable(text,before){
  toast(text,{label:'Undo',run:()=>{saveProjects(before); $('toast').hidden=true; refreshProjects();}});
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').hidden=true,6000);
}
function refreshProjects(){if(!$('view-home').hidden) renderHome(); else showProgress();}

function addTry(name){
  const before=loadProjects();
  if(!changeProject(name,p=>p.tries.push(new Date().toISOString()))) return;
  refreshProjects(); navigator.vibrate?.(12);
  document.querySelectorAll('.tries b').forEach(b=>b.animate?.([{transform:'scale(1.35)'},{transform:'none'}],{duration:320,easing:'cubic-bezier(.2,1.6,.4,1)'}));
  undoable(`Try ${findProject(name).times.length} saved.`,before);
}
function sendIt(name){
  const before=loadProjects(), now=new Date().toISOString();
  if(!changeProject(name,p=>{p.tries.push(now); p.sent=now;})) return;
  refreshProjects(); celebrate(findProject(name));
  $('sent').addEventListener('close',()=>undoable('Saved as sent.',before),{once:true});
}

// ---------- pictures and small pieces
// Without a photo a project gets a hold, always the same one, in the colour its name mentions if any.
// wall/hold-0..5.webp are stills of the 3D wall: 0 and 3 coral, 1 and 4 yellow, 2 and 5 teal.
function projectHold(p){
  const n=[...p.name].reduce((sum,c)=>sum*31+c.codePointAt(0)>>>0,7);
  const color=[/\b(red|orange|pink|coral)\b/i,/\b(yellow|gold)\b/i,/\b(green|blue|teal|mint)\b/i].findIndex(word=>word.test(p.name));
  return color<0?n%6:color+3*(n%2);
}
function projectPicture(p,cls=''){
  const image=`<img class="${cls}" src="${esc(p.picture||`wall/hold-${projectHold(p)}.webp`)}" alt="">`;
  return cls?image:`<span class="shot">${image}</span>`;   // on its own page the picture fills the top, elsewhere it is a print taped to the wall
}
// The same hold on today's wall, for the top of the project's page. Without WebGL the still stays.
let cover=null;   // {name,canvas,wall}
function liveCover(p){
  if(p.picture){cover?.wall.destroy(); cover=null; return;}
  const still=$('project').querySelector('img.cover');
  if(cover?.name===p.name){still.replaceWith(cover.canvas); cover.wall.repaint(); return;}   // only the tries changed
  cover?.wall.destroy(); cover=null;
  const canvas=Object.assign(document.createElement('canvas'),{className:'cover'}); still.after(canvas);
  const i=projectHold(p), wall=window.Wall?.create(canvas,{plain:true,holds:[{x:0,y:.12,size:.56,type:[0,3,5,4,1,2][i],rot:[-.05,.3,.1,0,-.1,.16][i],color:['#ff6d52','#ffc62e','#1fc0ab'][i%3],lit:1}]});
  if(wall){still.remove(); cover={name:p.name,canvas,wall};} else canvas.remove();
}
const triesHtml=p=>`<span class="tries"><b>${p.times.length}</b> ${p.times.length===1?'try':'tries'}${p.days>1?` over ${p.days} days`:''}</span>`;

function renderHomeProject(){
  const p=allProjects().find(q=>!q.sent), fix=p?.videos.at(-1)?.verdict?.key_mistake;
  $('home-project').innerHTML=p?`<h2 class="label">Project</h2><div class="working-on">
      <a href="${esc(projectLink(p.name))}">${projectPicture(p)}<span><b>${esc(p.name)}</b>${p.grade?`<span class="chip">${esc(p.grade)}</span>`:''}${triesHtml(p)}${fix?`<span class="muted">Work on: ${esc(fix.title)}</span>`:''}</span></a>
      <div class="actions"><button type="button" class="btn secondary" data-try="${esc(p.name)}">Add a try</button><button type="button" class="btn secondary" data-send="${esc(p.name)}">I sent it</button></div></div>`
    :`<h2 class="label">Project</h2><button type="button" class="next start-project" data-project-new><span><b>Add a climb</b><span class="muted">Count your tries</span></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

// ---------- Progress: the list, or one project
function showProgress(){
  let name=location.hash.split('/')[2]||'';
  try{name=decodeURIComponent(name);}catch{name='';}
  const p=name&&findProject(name);
  $('progress-main').hidden=!!p; $('project').hidden=!p;
  if(p){renderProject(p); return;}
  const list=allProjects(), row=q=>`<li><a href="${esc(projectLink(q.name))}">${projectPicture(q)}<span><b>${esc(q.name)}</b><span class="muted">${[q.grade,plural(q.times.length,'try','tries'),q.sent?'':q.times.length?'last '+shortDate(q.last):''].filter(Boolean).map(esc).join(', ')}</span></span>${q.sent?`<span class="sent-mark">Sent</span>`:'<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>'}</a></li>`;
  $('projects').innerHTML=list.length?`<ul class="project-list">${[...list.filter(q=>!q.sent),...list.filter(q=>q.sent)].map(row).join('')}</ul>`
    :`<p class="muted">Add a climb you keep coming back to.</p>`;
  const el=$('training-history');
  trainingReady.then(()=>{el.replaceChildren(); askTraining('mountHistory',el);});
}

function renderProject(p){
  const name=esc(p.name), byDay=new Map();
  for(const t of p.times){const k=dayKey(new Date(t)); byDay.set(k,[...(byDay.get(k)||[]),t]);}
  const days=[...byDay.values()].slice(-7), sentDay=p.sent&&dayKey(new Date(p.sent));
  const columns=days.map((tries,i)=>`<div class="${dayKey(new Date(tries[0]))===sentDay?'topped':''}" style="--c:var(--day-${new Date(tries[0]).getDay()});--n:${i}"><b>${tries.length}</b>${tries.slice(-12).map(()=>'<i class="lit"></i>').join('')}<span>${esc(shortDate(tries[0]))}</span></div>`).join('');
  const videos=p.videos.slice().reverse().map(a=>{const v=a.verdict||{}, when=esc(fmtWhen(a.when));
    return `<li class="attempt"><label>${p.videos.length>1?`<input type="checkbox" class="hpick" data-id="${a.id}" aria-label="Pick ${when} to compare">`:'<span></span>'}`+
      (a.thumb?`<img src="${esc(a.thumb)}" alt="">`:'<span class="ph"></span>')+
      `<span><b>${v.topped?'<span class="sent">Sent</span>':'Reached '+esc(v.reached||'?')}</b><span class="muted">${when}</span><span class="muted">${v.key_mistake?'Work on: '+esc(v.key_mistake.title):plural(v.foot_readjustments??0,'foot re-placement')}</span></span></label>`+
      `<button type="button" class="hdel" data-id="${a.id}" aria-label="Delete this video attempt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button></li>`;}).join('');
  $('project').innerHTML=`<header class="project-top">${projectPicture(p,'cover')}
      <a class="icon-btn" href="#/progress" aria-label="Back to Progress"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></a>
      <button type="button" class="icon-btn" data-project-edit="${name}" aria-label="Edit name, grade or photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4"/></svg></button>
      <div>${p.grade?`<span class="chip">${esc(p.grade)}</span>`:''}<h1>${name}</h1></div></header>
    <section class="card"><p class="project-count">${triesHtml(p)}</p>
    ${p.sent?`<h2 class="sent-mark">Sent ${esc(shortDate(p.sent))}</h2><button type="button" class="btn secondary" data-celebrate="${name}">See it on the wall</button>`
      :`<button type="button" class="btn" data-try="${name}">Add a try</button><button type="button" class="btn secondary" data-send="${name}">I sent it</button>`}
    ${columns?`<div class="ladder by-day" role="img" aria-label="Tries each day. ${days.map(t=>`${esc(shortDate(t[0]))}: ${t.length}`).join(', ')}">${columns}</div>`:''}</section>
    <div class="card wood"><h2 class="label"><label for="project-note">Beta</label></h2><textarea id="project-note" rows="4" maxlength="2000" placeholder="What worked, where you fell">${esc(p.note)}</textarea></div>
    ${p.photo?`<div class="card deep"><h2 class="label">Game</h2><button type="button" class="btn secondary" data-game="${name}">Climb it</button></div>`:''}
    ${videos?`<div class="card deep"><h2 class="label">Videos</h2>${ladder(p.videos)}<ul class="rows" id="history">${videos}</ul></div>`:''}
    <div id="hcompare-bar" hidden><button type="button" class="btn" id="hcompare" disabled></button></div>
    <div class="card compare" id="hcompare-out" hidden></div>
    <button type="button" class="btn quiet" data-project-delete="${name}">Delete this project</button>`;
  liveCover(p);
  $('project-note').onchange=e=>changeProject(p.name,q=>q.note=e.target.value.trim());
}

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-try],[data-send],[data-game],[data-celebrate],[data-project-new],[data-project-edit],[data-project-delete]');
  if(!b) return;
  const d=b.dataset;
  if('try' in d) addTry(d.try);
  else if('send' in d) sendIt(d.send);
  else if('celebrate' in d) celebrate(findProject(d.celebrate));
  else if('game' in d) Climbs.fromProject(findProject(d.game));
  else if('projectNew' in d) openForm();
  else if('projectEdit' in d) openForm(findProject(d.projectEdit));
  else{
    const before=loadProjects(), videos=loadHistory(), name=d.projectDelete;
    saveProjects(before.filter(p=>p.name!==name)); saveHistory(videos.filter(a=>a.problem!==name));
    location.hash='#/progress';
    toast('Project deleted.',{label:'Undo',run:()=>{saveProjects(before); saveHistory(videos); $('toast').hidden=true; refreshProjects();}});
  }
});
document.addEventListener('tabshow',e=>{
  if(e.detail.tab==='progress'){showProgress(); scrollTo(0,0);}
  if(e.detail.tab==='coach') $('project-names').innerHTML=allProjects().map(p=>`<option value="${esc(p.name)}">`).join('');
});

// ---------- add or edit
let editing=null, newPhoto=null;
function openForm(p){
  editing=p||null; newPhoto=null;
  $('project-form-title').textContent=p?'Edit project':'Add a project';
  $('project-name').value=p?.name||''; $('project-grade').value=p?.grade||''; $('project-name').setCustomValidity('');
  $('project-preview').hidden=!p?.photo; if(p?.photo) $('project-preview').src=p.photo;
  $('project-photo-label').textContent=p?.photo?'Change the photo':'Add a photo';
  $('project-form').returnValue=''; $('project-form').showModal();
}
$('project-photo').onchange=async e=>{
  const f=e.target.files[0]; if(!f) return;
  const url=URL.createObjectURL(f), image=new Image(); image.src=url;
  try{
    await image.decode();
    const k=Math.min(1,900/Math.max(image.naturalWidth,image.naturalHeight)), c=document.createElement('canvas');
    c.width=Math.round(image.naturalWidth*k); c.height=Math.round(image.naturalHeight*k);
    c.getContext('2d').drawImage(image,0,0,c.width,c.height); newPhoto=c.toDataURL('image/jpeg',.72);
    $('project-preview').src=newPhoto; $('project-preview').hidden=false; $('project-photo-label').textContent='Change the photo';
  }catch{$('project-photo-label').textContent="That photo couldn't be opened. Try a JPEG.";}
  finally{URL.revokeObjectURL(url); e.target.value='';}
};
$('project-name').oninput=e=>{
  const name=e.target.value.trim();
  e.target.setCustomValidity(!name?'Give it a name.':name!==editing?.name&&findProject(name)?'You already have a project with this name.':'');
};
$('project-form').onclose=()=>{
  if($('project-form').returnValue!=='save') return;
  const name=$('project-name').value.trim(), old=editing?.name; if(!name) return;
  const saved=changeProject(old||name,p=>{p.name=name; p.grade=$('project-grade').value.trim(); if(newPhoto) p.photo=newPhoto;});
  if(!saved) return;
  if(old&&old!==name) saveHistory(loadHistory().map(a=>a.problem===old?{...a,problem:name}:a));
  if(location.hash===projectLink(name)) showProgress(); else location.hash=projectLink(name);
};

// ---------- the send: one hold per try, lit from the ground up, and a picture to share
let party=null;
function celebrate(p){
  const box=$('sent'), old=box.querySelector('canvas'), canvas=old.cloneNode(); old.replaceWith(canvas);   // a lost context can't be reused
  $('sent-name').textContent=p.name+(p.grade&&!p.name.includes(p.grade)?', '+p.grade:'');
  $('sent-facts').textContent=p.times.length===1?'First try':plural(p.times.length,'try','tries')+(p.days>1?` over ${p.days} days`:'');
  box.showModal();
  const half=canvas.clientHeight/canvas.clientWidth, n=Math.min(12,Math.max(3,p.times.length));
  // Holds go between the text and the buttons. The wall is 2 units wide.
  const unit=2/canvas.clientWidth, floor=canvas.clientHeight-box.querySelector('.sent-actions').offsetTop, text=box.querySelector('.sent-text');
  const under=-half+floor*unit+.06, over=half-(text.offsetTop+text.offsetHeight)*unit-.06, size=Math.min(.22,Math.max(.12,(over-under)/n*.62)), low=under+size, top=over-size;
  const holds=Array.from({length:n},(_,i)=>({x:(i%2?1:-1)*(.34+.18*Math.sin(i*2.3+1)),y:low+(top-low)*i/(n-1),size,rot:Math.sin(i*4.1)*.35,
    type:[0,3,5,4,1,2][i%6],delay:i*50}));
  party=window.Wall?.create(canvas,{holds,area:box})||null;
  const mine=party, step=Math.min(280,2400/n);
  if(party) holds.forEach((_,i)=>setTimeout(()=>{if(party===mine){party.light(i,1); party.pop(i);}},calm()?0:700+i*step));
  $('sent-share').hidden=!party; $('sent-share').onclick=()=>sharePicture(p,n);
}
$('sent-close').onclick=()=>$('sent').close();
$('sent').addEventListener('close',()=>{party?.destroy(); party=null;});

async function sharePicture(p,n){
  for(let i=0;i<n;i++) party?.light(i,1);
  const wall=party?.picture(); if(!wall){toast('The picture is still loading. Try again in a moment.'); return;}
  const W=1080, H=Math.min(2400,Math.round(W*wall.height/wall.width)), c=Object.assign(document.createElement('canvas'),{width:W,height:H}), g=c.getContext('2d');
  g.drawImage(wall,0,0,W,W*wall.height/wall.width);
  const shade=g.createLinearGradient(0,0,0,H*.4); shade.addColorStop(0,'#0e0614d0'); shade.addColorStop(1,'#0e061400'); g.fillStyle=shade; g.fillRect(0,0,W,H*.4);
  const line=(text,size,y,color)=>{
    g.fillStyle=color; g.font=`900 ${size}px Archivo, system-ui, sans-serif`; if('fontStretch' in g) g.fontStretch='expanded';
    const wide=g.measureText(text).width, k=Math.min(1,(W-140)/wide); g.save(); g.translate(70,y); g.scale(k,k); g.fillText(text,0,0); g.restore();
  };
  line('Sent',240,270,'#ffc62e'); line($('sent-name').textContent,66,370,'#fbf3fc'); line($('sent-facts').textContent,46,440,'#fbf3fc');
  const blob=await new Promise(done=>c.toBlob(done,'image/jpeg',.92)), file=new File([blob],'sent.jpg',{type:'image/jpeg'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch(err){if(err.name!=='AbortError') toast("The picture couldn't be shared.");} return;}
  const link=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:'sent.jpg'}); link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
