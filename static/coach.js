// Coach tab (video attempts, photo beta) and the attempt history on the Progress tab.
// Analysis needs the Python server (/api); $, esc, store and toast come from app.js.
// Start / finish taps on a photo or video frame. The first start hold sets the route color;
// the finish limits the route to holds between them.
function makeTapper(img, wrap, modeBox, statusEl, onChange){
  const st={marks:[],mode:'start'};
  const render=()=>{
    wrap.querySelectorAll('.mark').forEach(n=>n.remove());
    for(const m of st.marks){
      const d=document.createElement('div'); d.className='mark '+m.role; d.textContent={start:'S',finish:'F',color:'C'}[m.role];
      d.style.left=(m.x*100)+'%'; d.style.top=(m.y*100)+'%'; wrap.appendChild(d);
    }
    modeBox.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('on',b.dataset.mode===st.mode));
    const starts=st.marks.filter(m=>m.role==='start').length, fin=st.marks.some(m=>m.role==='finish');
    if(img.naturalWidth) statusEl.textContent=!starts?'Tap the start hold, or both if there are two.'
      :!fin?(st.mode==='start'?'Tap the second start hold, or press Finish and tap the top hold.':'Now tap the finish hold.')
      :'Ready. If the route starts on a volume, press Color and tap one of its holds.';
  };
  img.addEventListener('click',e=>{
    if(!img.naturalWidth) return;
    const r=img.getBoundingClientRect();
    const p={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,role:st.mode};
    if(st.mode==='finish') st.marks=st.marks.filter(m=>m.role!=='finish');
    else if(st.mode==='color'){const c=st.marks.filter(m=>m.role==='color'); if(c.length>=4) st.marks.splice(st.marks.indexOf(c[0]),1);}
    else{const s=st.marks.filter(m=>m.role==='start'); if(s.length>=2) st.marks.splice(st.marks.indexOf(s[1]),1);}
    st.marks.push(p);
    if(st.mode==='start'&&st.marks.filter(m=>m.role==='start').length>=2) st.mode='finish';
    render(); onChange();
  });
  modeBox.onclick=e=>{const b=e.target.closest('button'); if(!b) return;
    if(b.dataset.mode) st.mode=b.dataset.mode; else {st.marks=[]; st.mode='start'; onChange();}
    render();};
  st.reset=()=>{st.marks=[]; st.mode='start'; render();};
  st.render=render;
  st.primary=()=>{const m=st.marks.find(m=>m.role==='start')||st.marks[0]; return m?[m.x,m.y]:null;};
  render();
  return st;
}
let file=null, tap=null, edits=[], photoUrl=null, roleId=null;
let busy=false, dirty=false, press=null, revision=0, resultVersion=-1;
const roleDialog=$('roles');
const angleStyle=a=>a<-3?'Slab':a<=15?'Vertical':a<=50?'Overhang':'Roof';
function showAngle(){
  const a=Number($('angle').value);
  $('angv').textContent=a; $('angle-style').textContent=angleStyle(a);
}
$('angle').oninput=showAngle;
// Wall angle from the phone's tilt sensor: hold the phone flat against the wall, screen
// facing you, top edge up. beta = 90 on a vertical wall, < 90 on slab, > 90 overhanging.
$('measure').onclick=async()=>{
  const st=$('measure-status');
  if(!('DeviceOrientationEvent' in window)){st.textContent='No tilt sensor here. Use the slider.';return;}
  try{
    if(typeof DeviceOrientationEvent.requestPermission==='function'){
      if(await DeviceOrientationEvent.requestPermission()!=='granted') throw Error('permission denied');
    }
  }catch(err){st.textContent='Tilt sensor blocked ('+err.message+'). iPhones need https; use the slider.';return;}
  st.textContent='Hold the phone flat on the wall, top edge up… measuring in 3 s';
  const samples=[]; const h=e=>{if(e.beta!=null) samples.push(e.beta);};
  window.addEventListener('deviceorientation',h);
  setTimeout(()=>{
    window.removeEventListener('deviceorientation',h);
    if(samples.length<5){st.textContent='No sensor readings. On iPhone this needs https; use the slider.';return;}
    samples.sort((a,b)=>a-b);
    const angle=Math.round(samples[samples.length>>1]-90);
    $('angle').value=angle; showAngle();
    st.textContent=`Measured ${angle}° (${angleStyle(angle).toLowerCase()}).`;
  },3000);
};
$('tol').oninput=e=>$('tolv').textContent=e.target.value;
function pickPhoto(f){
  if(!f) return;
  if(f.type && !f.type.startsWith('image/')){toast('That file is not an image.');return;}
  $('fname').textContent=f.name; $('tap-card').hidden=false;
  revision++;
  file=f;
  if(photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl=URL.createObjectURL(file);
  $('photo-status').textContent='Loading photo…';
  $('photo').onerror=()=>previewFallback(f);
  $('photo').onload=()=>photoTaps.render();
  $('photo').src=photoUrl;
  $('out').hidden=true;
  tap=null;
  dirty=false;
  edits=[];
  photoTaps.reset();
  updateButtons();
}
$('camera').onchange=e=>{pickPhoto(e.target.files[0]); e.target.value='';};
$('file').onchange=e=>{pickPhoto(e.target.files[0]); e.target.value='';};
const photoCard=$('photo-card');
['dragenter','dragover'].forEach(t=>photoCard.addEventListener(t,e=>{e.preventDefault();photoCard.classList.add('dragging');}));
['dragleave','drop'].forEach(t=>photoCard.addEventListener(t,e=>{e.preventDefault();photoCard.classList.remove('dragging');}));
photoCard.addEventListener('drop',e=>pickPhoto(e.dataTransfer.files[0]));
async function previewFallback(f){
  // Chrome and Firefox can't show HEIC (iPhone) photos, so ask the server for a JPEG copy.
  $('photo').onerror=()=>{$('photo-status').textContent="This photo couldn't be opened. Try a JPEG or PNG.";};
  try{
    const fd=new FormData(); fd.append('image',f);
    const r=await fetch('api/preview',{method:'POST',body:fd});
    if(!r.ok) throw Error((await r.json()).detail||'unreadable');
    if(photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl=URL.createObjectURL(await r.blob());
    $('photo').src=photoUrl;
  }catch(err){$('photo-status').textContent="This photo couldn't be opened: "+err.message;}
}
const photoTaps=makeTapper($('photo'),$('wrap'),$('modes'),$('photo-status'),()=>{
  tap=photoTaps.primary();
  revision++;
  $('out').hidden=true;
  updateButtons();
});

function updateButtons(){
  $('go').disabled=busy||!tap;
  $('go').textContent=!tap?'Tap your start hold first':'Analyze';
  $('apply').disabled=busy||!dirty||resultVersion!==revision;
  layoutCoach();
}

function renderResults(d){
  $('out').hidden=false;
  $('result').src=d.annotated;
  $('hit-areas').setAttribute('viewBox',`0 0 ${d.image_width} ${d.image_height}`);
  edits=d.candidates;
  renderTargets();
  const g=d.grade;
  const sc=d.scale; $('scale-info').textContent=sc?`Scale: ${sc.source}, route about ${sc.route_height_m} m tall.`:'';
  $('grade').textContent=g.grade;
  $('why').textContent=(g.low!=null?`Likely V${g.low} to V${g.high}. `:'')+g.why[0].toUpperCase()+g.why.slice(1);
  $('warn').textContent=d.warning||'';
  const dirs=['down','down-left','down-right','left','right','up','up-left','up-right'];
  $('holds').innerHTML=d.holds.map(h=>{
    const cur=(edits.find(e=>e.id===h.id)||{}).pull_override||'';
    const pick=h.role==='foot'?'':`<label for="pull-${h.id}">Pull direction</label><select id="pull-${h.id}" class="pull-pick" data-hold-id="${h.id}"><option value="">Use the guess</option>`+
      dirs.map(x=>`<option value="${x}"${x===cur?' selected':''}>${x}</option>`).join('')+'</select>';
    return `<li><div class="split"><b>Hold ${h.id}, ${esc(h.role)}</b><span class="muted">${h.width_cm} cm</span></div><p>${esc(h.kind)}. ${esc(h.pull_label)}${cur?'':' (guess)'}</p>${pick}</li>`;
  }).join('');
  stopPlay(); moves=d.moves; step=0;
  $('moves').innerHTML=moves.map(m=>`<li>${moveHtml(m)}</li>`).join('');
  $('moves-box').hidden=!moves.length;
  showStep();
}

// Step through the beta one move at a time; the two holds of the move stand out on the photo.
let moves=[], step=0;
const sentence=t=>t?t[0].toUpperCase()+t.slice(1):'';
const moveHtml=m=>`<div class="split"><b>${m.hand?esc(m.hand[0].toUpperCase()+m.hand.slice(1))+' hand to hold '+m.to:`Hold ${m.frm} to ${m.to}`}</b><span class="muted">${Math.round(m.distance_cm)} cm</span></div>`+
  `<p>${m.technique?`<b>${esc(sentence(m.technique))}.</b> ${esc(sentence(m.balance))}`:esc(sentence(m.hint))}</p>`;
function showStep(){
  const m=moves[step];
  $('step-box').hidden=!m;
  drawBeta(m);
  $('hit-areas').classList.toggle('stepping',!!m&&!dirty);
  if(!m) return;
  $('step-count').textContent=`Move ${step+1} of ${moves.length}`;
  $('step-cue').innerHTML=moveHtml(m);
  $('step-prev').disabled=step===0; $('step-next').disabled=step===moves.length-1;
  $('hit-areas').querySelectorAll('polygon').forEach(p=>p.classList.toggle('current',[m.frm,m.to].includes(Number(p.dataset.holdId))));
}
$('step-prev').onclick=()=>{stopPlay();step--;showStep();};
$('step-next').onclick=()=>{stopPlay();step++;showStep();};
// Draw the reach on the photo: an arc from hold to hold, with the hand that moves.
const middle=id=>{
  const p=edits.find(e=>e.id===id)?.polygon; if(!p) return null;
  const xs=p.map(q=>q[0]), ys=p.map(q=>q[1]);
  return [(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
};
function drawBeta(m){
  const box=$('hit-areas').viewBox.baseVal, a=m&&middle(m.frm), b=m&&middle(m.to);
  $('beta').setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
  if(!a||!b||dirty){$('beta').innerHTML='';return;}
  const u=box.width/100, dx=b[0]-a[0], dy=b[1]-a[1], side=m.hand==='left'?1:-1;
  const path=`M${a}Q${(a[0]+b[0])/2+dy*.22*side} ${(a[1]+b[1])/2-dx*.22*side} ${b}`;
  $('beta').innerHTML=`<path class="reach-under" d="${path}" pathLength="1" stroke-width="${u*2.6}"/><path class="reach" d="${path}" pathLength="1" stroke-width="${u*1.4}"/>`+
    `<circle class="ping" cx="${b[0]}" cy="${b[1]}" r="${u*7}" stroke-width="${u*.8}"/>`+
    `<g class="hand" transform="translate(${b})"><circle r="${u*4.2}"/><text y="${u*1.9}" font-size="${u*5.4}">${m.hand?m.hand[0].toUpperCase():m.to}</text></g>`;
}
let playing=0;
function stopPlay(){clearInterval(playing); playing=0; $('step-play').textContent='Play the beta';}
$('step-play').onclick=()=>{
  if(playing){stopPlay();return;}
  step=0; showStep(); $('step-play').textContent='Stop';
  $('editor').scrollIntoView({behavior:calm()?'auto':'smooth',block:'start'});
  playing=setInterval(()=>{if(step>=moves.length-1||$('view-coach').hidden){stopPlay();return;} step++; showStep();},2000);
};

// Arrow direction picker: a photo can't show which side is incut, so let the climber set it.
$('holds').addEventListener('change',e=>{
  const sel=e.target.closest('.pull-pick'); if(!sel||busy||resultVersion!==revision) return;
  const hold=edits.find(c=>c.id===Number(sel.dataset.holdId)); if(!hold) return;
  hold.pull_override=sel.value||null;
  dirty=true;
  $('edit-status').textContent='Recalculate to redraw the arrows, moves and grade.';
  updateButtons();
});

function renderTargets(){
  const focusedId=document.activeElement?.dataset.holdId;
  const polygons=edits.map(hold=>{
    const polygon=document.createElementNS('http://www.w3.org/2000/svg','polygon');
    polygon.setAttribute('points',hold.polygon.map(point=>point.join(',')).join(' '));
    polygon.setAttribute('class',hold.included?'hold-target':'hold-target excluded');
    polygon.setAttribute('tabindex','0');
    polygon.setAttribute('role','button');
    polygon.setAttribute('aria-pressed',String(hold.included));
    polygon.setAttribute('aria-label',`Hold ${hold.id}, ${hold.role}`);
    polygon.dataset.holdId=hold.id;
    polygon.dataset.role=hold.role;
    return polygon;
  });
  $('hit-areas').replaceChildren(...polygons);
  showStep();
  if(focusedId) polygons.find(p=>p.dataset.holdId===focusedId)?.focus({preventScroll:true});
}

function changeHold(id,role){
  if(busy||resultVersion!==revision) return;
  const hold=edits.find(candidate=>candidate.id===id);
  if(!hold) return;
  if(role){
    hold.role=role;
    hold.included=true;
  }else{
    hold.included=!hold.included;
  }
  dirty=true;
  $('result').src=photoUrl;
  $('edit-status').textContent='Recalculate to update the arrows, moves and grade.';
  renderTargets();
  updateButtons();
}

function chooseRole(id){
  if(busy||roleDialog.open||resultVersion!==revision) return;
  roleId=id;
  $('role-title').textContent=`Role for hold ${id}`;
  roleDialog.returnValue='';
  roleDialog.showModal();
}

roleDialog.onclose=()=>{
  const role=roleDialog.returnValue;
  if(role&&role!=='cancel') changeHold(roleId,role);
};

function targetId(event){
  return Number(event.target.dataset.holdId);
}

function clearPress(){
  if(press) clearTimeout(press.timer);
  press=null;
}

const targets=$('hit-areas');
targets.onpointerdown=e=>{
  const id=targetId(e);
  if(!id||busy||!e.isPrimary||e.button!==0) return;
  clearPress();
  targets.setPointerCapture(e.pointerId);
  const timer=setTimeout(()=>{
    clearPress();
    chooseRole(id);
  },500);
  press={id,timer,pointerId:e.pointerId,x:e.clientX,y:e.clientY};
};
targets.onpointermove=e=>{
  if(press?.pointerId===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10) clearPress();
};
targets.onpointerup=e=>{
  if(press?.pointerId!==e.pointerId) return;
  const id=press.id;
  clearPress();
  changeHold(id);
};
targets.onpointercancel=clearPress;
targets.onlostpointercapture=clearPress;
targets.oncontextmenu=e=>{
  if(targetId(e)||press) e.preventDefault();
};
targets.onkeydown=e=>{
  const id=targetId(e);
  if(!id||!['Enter',' '].includes(e.key)) return;
  e.preventDefault();
  if(e.repeat) return;
  if(e.shiftKey) chooseRole(id);
  else changeHold(id);
};

async function requestAnalysis(isEdit){
  if(busy||!file||!tap) return;
  const version=revision;
  busy=true;
  updateButtons();
  working(isEdit?'Recalculating…':'Finding the holds…');
  const fd=new FormData();
  fd.append('image',file);
  fd.append('wall_angle',$('angle').value);
  fd.append('height_cm',$('height').value);
  fd.append('ape_cm',$('ape').value);
  fd.append('route_height_m',$('rh').value||0);
  if(isEdit){
    fd.append('holds',JSON.stringify(edits));
  }else{
    fd.append('tap_x',tap[0]);
    fd.append('tap_y',tap[1]);
    fd.append('tolerance',$('tol').value);
    fd.append('foot_frac',$('foot').value/100);
    fd.append('marks',JSON.stringify(photoTaps.marks));
  }
  try{
    const r=await send(isEdit?'api/reanalyze':'api/analyze',fd,file);
    const d=await r.json();
    if(!r.ok) throw Error(typeof d.detail==='string'?d.detail:'Check the photo and analysis settings.');
    if(version!==revision) return;
    resultVersion=version;
    dirty=false;
    if(!isEdit){
      const badge=$('detector-mode');
      const label=d.detector==='yolo'?'AI hold detector':d.detector==='color'?'Color mode':'';
      badge.textContent=label;
      badge.hidden=!label;
    }
    renderResults(d);
    $('edit-status').textContent=isEdit?'Route updated.':'';
    if(!isEdit) reveal($('out'));
  }catch(err){
    if(version===revision) failed('Analysis failed: ',err);
  }finally{
    busy=false;
    working('');
    updateButtons();
  }
}
$('go').onclick=()=>requestAnalysis(false);
$('apply').onclick=()=>requestAnalysis(true);

// ---------- attempt check (video)
let vfile=null, vtap=null, vbusy=false;
const MB=1024*1024, MAX_VIDEO=200*MB;   // same limit as server.py
function vbuttons(){
  $('vgo').disabled=vbusy||!vfile||!vtap;
  $('vgo').textContent=!vtap?'Tap your start hold first':'Check attempt';
  $('vpick').classList.toggle('secondary',!!vfile);
  $('vpick').textContent=vfile?'Choose another video':'Choose a video';
  layoutCoach();
}
$('vfile').onchange=async e=>{
  let f=e.target.files[0];
  if(!f){e.target.value=''; return;}
  if(f.size>MAX_VIDEO){toast('That video is '+Math.round(f.size/MB)+' MB and the limit is '+MAX_VIDEO/MB+' MB. Trim it to just the attempt.',OK); return;}
  // Keep our own copy. Files from Photos and iCloud can change or vanish before the second upload.
  working('Opening the video…');
  try{f=new File([await readFile(f)],f.name,{type:f.type});}catch{toast(UNREADABLE,OK); return;}finally{e.target.value=''; working('');}
  vfile=f; vtap=null; vTaps.reset(); $('vout').hidden=true;
  $('vframe').removeAttribute('src'); $('v-status').textContent='Finding a steady view of the wall…'; vbuttons();
  try{
    const fd=new FormData(); fd.append('video',f);
    const r=await send('api/attempt/frame',fd,f);
    if(!r.ok) throw Error((await r.json()).detail||'unreadable video');
    const blob=await r.blob();
    if(vfile!==f) return;   // another video was picked meanwhile
    $('vframe').src=URL.createObjectURL(blob);
    $('vframe').onload=()=>vTaps.render();
  }catch(err){if(vfile===f){vfile=null; failed("This video couldn't be opened: ",err);}}
  vbuttons();
};
const vTaps=makeTapper($('vframe'),$('vwrap'),$('vmodes'),$('v-status'),()=>{
  vtap=vTaps.primary(); $('vout').hidden=true; vbuttons();
});
$('vgo').onclick=async()=>{
  if(vbusy||!vfile||!vtap) return;
  const clip=vfile;
  vbusy=true; vbuttons(); working('Watching your attempt. This can take a minute.');
  const fd=new FormData();
  fd.append('video',vfile); fd.append('tap_x',vtap[0]); fd.append('tap_y',vtap[1]);
  fd.append('marks',JSON.stringify(vTaps.marks));
  fd.append('wall_angle',$('angle').value); fd.append('height_cm',$('height').value);
  fd.append('ape_cm',$('ape').value); fd.append('route_height_m',$('rh').value||0);
  try{
    const r=await send('api/attempt',fd,clip);
    const text=await r.text();
    let d; try{d=JSON.parse(text);}catch{throw Error(`server error ${r.status}: ${text.slice(0,200)}`);}
    if(!r.ok) throw Error(typeof d.detail==='string'?d.detail:'Check the video and settings.');
    const v=d.verdict, k=v.key_mistake;
    showHighPoint(v);
    $('vkey').innerHTML=k?`<h2>${esc(k.title)}</h2><p>${esc(k.detail)}</p>`+
        (k.t!=null?`<button type="button" class="btn" data-seek="${k.t}">Watch it at ${k.t.toFixed(1)} s</button>`:'')+
        `<div class="drill"><b>Drill</b><p>${esc(k.drill)}</p>${window.Training&&DRILL_WORKOUT[k.key]?`<a class="btn" href="#/train/workout/${DRILL_WORKOUT[k.key]}">Open the workout</a>`:''}</div>`
      :'<p>No clear mistake found. Try a harder route, or film from straight behind so your arms and feet are visible.</p>';
    $('vgood').textContent=v.went_well;
    if(playerUrl) URL.revokeObjectURL(playerUrl);
    $('vplayer').src=playerUrl=URL.createObjectURL(clip);
    const climbing=v.per_move.reduce((sum,m)=>sum+(m.seconds||0),0);
    $('vstats').innerHTML=[[climbing.toFixed(1)+' s','climbing'],[v.foot_readjustments,'foot re-placements'],
      [v.median_elbow_deg!=null?v.median_elbow_deg+'°':'–','elbow angle when set (180° is straight)']].map(([n,l])=>`<div><b>${n}</b>${l}</div>`).join('');
    $('vnote').textContent=`You were visible in ${d.frames_with_pose} of ${d.frames} frames.`+(d.camera_moved?' The camera moved, so the frames were lined up.':'')+(v.visibility_note?' '+v.visibility_note:'');
    $('vresult').src=d.annotated;
    $('vseq').innerHTML=v.hand_sequence.map(u=>`<li class="split"><span><b>Hold ${u.hold}</b>, ${esc(u.hand)} hand`+
      `${v.beta_hand_swaps.includes(u.hold)?'<br><span class="muted">The suggested beta uses the other hand</span>':''}</span><span class="muted">${u.t.toFixed(1)} s</span></li>`).join('');
    $('vmoves').innerHTML=v.per_move.map(m=>{
      const time=m.reached?(m.seconds!=null?m.seconds.toFixed(1)+' s':'Done'):m.status==='came off'?'<span class="bad">Came off</span>':esc(m.status);
      const notes=[m.slow?`slow: ${m.active_s.toFixed(1)} s of moving (aim for about 2 s)`:'',
        m.rest_s>=1?`${m.rest_s.toFixed(1)} s resting on straight arms`:'',
        m.foot_replacements?`${m.foot_replacements} foot re-placement${m.foot_replacements>1?'s':''}`:'',
        m.hips_outside_frac>0?`hips outside your feet ${Math.round(m.hips_outside_frac*100)}% of the time`:'',
        (m.unseen||[]).length?`couldn't see your ${m.unseen.join(' or ')} here`:''].filter(Boolean).join(', ');
      return `<li><div class="split"><b>Move ${m.move}, to hold ${m.hold}</b><b>${time}</b></div>${notes?`<p class="muted">${notes[0].toUpperCase()+notes.slice(1)}</p>`:''}</li>`;}).join('');
    showCompare(v,d.annotated);
    $('vout').hidden=false; reveal($('vout'));
  }catch(err){failed('Attempt check failed: ',err);}
  finally{vbusy=false; working(''); vbuttons();}
};
let playerUrl=null;
// Key mistake (attempt.py) -> workout that trains it (training/data.js)
const DRILL_WORKOUT={quiet_feet:'quiet-feet',straight_arms:'straight-arms',hips_over_feet:'straight-arms',flow:'mileage'};
$('vkey').onclick=e=>{
  const b=e.target.closest('[data-seek]'); if(!b) return;
  const player=$('vplayer');
  player.scrollIntoView({behavior:'smooth',block:'center'});
  player.currentTime=Math.max(0,Number(b.dataset.seek)-1);
  player.play().catch(()=>{});
};

// ---------- which cards show, and whether the computer answers
let coachMode='video';
function layoutCoach(){
  const video=coachMode==='video';
  $('coach-video').hidden=!video; $('coach-photo').hidden=video; $('photo-settings').hidden=video;
  $('vtap-card').hidden=!vfile; $('tap-card').hidden=!file;
  $('wall-card').hidden=video?!vfile:!file;
  $('vgo').hidden=!video||!vfile||vbusy; $('go').hidden=video||!file||busy;
  $('vout').classList.toggle('off',!video); $('out').classList.toggle('off',video);
}
function working(text){
  $('working-text').textContent=text; $('working').hidden=!text;
  $('vwrap').classList.toggle('scanning',!!text); $('wrap').classList.toggle('scanning',!!text);
}
// The attempt as a wall: one hold per hand hold, lit up to the high point, and the camera climbs there.
let climb=null;
function highPoint(v){const m=/^(\d+) of (\d+)/.exec(v?.reached||''); return m?{got:Number(m[1]),of:Number(m[2])}:null;}
function showHighPoint(v){
  const h=highPoint(v);
  $('vscene').hidden=!h; climb?.destroy(); climb=null;
  if(!h) return;
  $('vreached').textContent=v.topped?'Sent':h.got;
  $('vreached-of').textContent=v.topped?`all ${h.of} hand holds`:`of ${h.of} hand holds reached`;
  $('vscene').classList.toggle('sent',!!v.topped);
  const canvas=$('v3d').cloneNode(); $('v3d').replaceWith(canvas);   // a lost context can't be reused
  // Only 14 holds fit in the scene, so a very long route shows its last ones up to the high point.
  const first=Math.max(0,Math.min(h.of-14,h.got-10)), shown=Math.min(14,h.of-first);
  const holds=Array.from({length:shown},(_,k)=>{const i=first+k;
    return {x:[.2,.64,.26,.68,.34][i%5],y:k*.46,size:.2+.03*(i%2),type:[1,0,3,2,4][i%5],rot:[.2,-.25,.35,.1,-.15][i%5],
      color:Wall.COLORS[i%3],lit:0,now:!v.topped&&i===h.got?1:0,delay:k*60};});
  requestAnimationFrame(()=>{   // the result is visible by then, so the canvas has a size
    climb=Wall.create(canvas,{holds,fit:true}); canvas.hidden=!climb;
    if(!climb) return;
    const top=Math.max(0,h.got-1-first), ms=900+top*260, mine=climb;
    mine.camera(0,top*.46-.1,{from:{x:0,y:.2},ms,done:()=>{if(climb===mine&&h.got) mine.pop(top);}});
    for(let k=0;k<h.got-first&&k<shown;k++) setTimeout(()=>climb===mine&&mine.light(k,1),350+ms*k/(top+1));
  });
}

// The climber in the viewfinder: head, spine, left arm, right arm, left leg, right leg.
const POSES=[
  [[160,82],[[160,98],[158,146]],[[160,104],[134,112],[122,88]],[[160,104],[190,112],[204,122]],[[158,146],[132,162],[122,192]],[[158,146],[186,166],[197,202]]],
  [[168,74],[[167,90],[162,138]],[[167,96],[138,108],[122,88]],[[167,96],[196,78],[197,48]],[[162,138],[130,156],[122,192]],[[162,138],[180,170],[197,202]]],
  [[172,68],[[171,84],[170,132]],[[171,90],[140,100],[122,88]],[[171,90],[200,76],[197,48]],[[170,132],[136,152],[122,192]],[[170,132],[196,150],[204,122]]],
];
const [head,...limbs]=document.querySelector('.climber').children;
function drawPose(t){
  const n=POSES.length*2-2, at=t%n, i=Math.floor(at), idx=k=>{k%=n; return k<POSES.length?k:n-k;};
  let f=Math.min(1,(at-i)*1.8); f=f*f*(3-2*f);
  const A=POSES[idx(i)],B=POSES[idx(i+1)], mix=(a,b)=>a.map((v,k)=>(v+(b[k]-v)*f).toFixed(1));
  const [x,y]=mix(A[0],B[0]); head.setAttribute('cx',x); head.setAttribute('cy',y);
  limbs.forEach((l,k)=>l.setAttribute('points',A[k+1].map((p,m)=>mix(p,B[k+1][m]).join()).join(' ')));
}
drawPose(1);
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
(function climbLoop(now){
  if(!calm()&&!document.hidden&&!$('view-coach').hidden&&coachMode==='video'&&$('vout').hidden) drawPose((now||0)/1500);
  setTimeout(()=>requestAnimationFrame(climbLoop),33);
})(0);

const reveal=el=>el.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
const UNREADABLE="The browser couldn't read that file. If it's in iCloud or Photos, save it to this device first, then choose it again.";
async function readFile(f){   // the first read of an iCloud file can fail while it downloads
  for(let left=2;;left--){
    try{return await f.arrayBuffer();}
    catch(err){if(!left) throw err; await new Promise(ok=>setTimeout(ok,1000));}
  }
}
const OK={label:'OK',run:()=>$('toast').hidden=true};
function failed(prefix,err){toast(err.sending?err.message:prefix+err.message,OK);}
// POST a form. The browser gives the same vague error whether the file, the connection or the computer
// failed, so find out which before telling anyone.
async function send(path,body,upload){
  try{return await fetch(path,{method:'POST',body});}
  catch(err){
    const why=text=>Object.assign(Error(text),{sending:true});
    try{await upload.slice(0,1).arrayBuffer(); await upload.slice(-1).arrayBuffer();}
    catch{throw why(UNREADABLE);}
    if(await checkServer()) throw why('Your computer is on, but the connection dropped before it answered. Try again, or use a shorter clip.');
    throw why("Your computer isn't answering. Check that it's awake and online, then try again.");
  }
}
async function checkServer(){
  let up=false;
  const stop=new AbortController(), timer=setTimeout(()=>stop.abort(),5000);
  try{up=(await fetch('api/health',{signal:stop.signal,cache:'no-store'})).ok;}catch{}
  clearTimeout(timer);
  $('server-off').hidden=up;
  return up;
}
$('server-retry').onclick=checkServer;
document.addEventListener('tabshow',e=>{
  const {tab,sub,changed}=e.detail;
  if(tab==='progress') showProgress();
  if(tab!=='coach') return;
  if(sub==='photo'||sub==='video') coachMode=sub;
  document.querySelectorAll('[data-coach]').forEach(a=>a.dataset.coach===coachMode?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'));
  layoutCoach();
  if(changed) checkServer();
});
document.querySelectorAll('label.btn').forEach(l=>l.addEventListener('keydown',e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault(); l.click();}
}));

// ---------- attempt history (localStorage) and comparison
// Moves are numbered along the route, so compare attempts with the same start and finish taps.
const HKEY='attempts', HMAX=40;
const loadHistory=()=>{const a=store.get(HKEY,[]); return Array.isArray(a)?a:[];};
const saveHistory=a=>{
  for(let list=a.slice(-HMAX);;list=list.slice(1)){   // drop the oldest if storage is full
    try{localStorage.setItem(HKEY,JSON.stringify(list));return;}catch{if(list.length<=1) return;}
  }
};
$('vproblem').value=localStorage.getItem('lastProblem')||'';
function thumbnail(dataUrl){
  return new Promise(res=>{const im=new Image();im.onload=()=>{
    const c=document.createElement('canvas'),k=240/Math.max(im.width,im.height);
    c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',0.7));};
    im.onerror=()=>res('');im.src=dataUrl;});
}
async function showCompare(v,annotated){
  const problem=$('vproblem').value.trim()||'Unnamed problem';
  localStorage.setItem('lastProblem',$('vproblem').value.trim());
  const list=loadHistory();
  // Compare with your own best try on this problem: topped first, then highest move, then fastest.
  const score=a=>{const v=a.verdict||{}, pm=v.per_move||[];
    return [v.topped?1:0, pm.filter(m=>m.reached).length, -pm.reduce((t,m)=>t+(m.seconds||0),0)];};
  const better=(a,b)=>{const x=score(a),y=score(b); for(let i=0;i<3;i++) if(x[i]!==y[i]) return x[i]>y[i]; return false;};
  const prev=list.filter(a=>a.problem===problem).reduce((best,a)=>!best||better(a,best)?a:best,null);
  const entry={id:Date.now(),when:new Date().toISOString(),problem,thumb:await thumbnail(annotated),verdict:v};
  list.push(entry); saveHistory(list); renderHistory();
  const btn=$('vcompare'); $('vcompare-out').hidden=true;
  $('vcompare-box').hidden=!prev;
  if(!prev) return;
  btn.textContent='Compare with your best try, '+fmtWhen(prev.when);
  btn.onclick=()=>compareInto($('vcompare-out'),prev,entry);
}
const fmtWhen=w=>new Date(w).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
async function compareInto(box,before,after){
  try{
    const r=await fetch('api/compare',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({before:before.verdict,after:after.verdict})});
    const c=await r.json(); if(!r.ok) throw Error(typeof c.detail==='string'?c.detail:'compare failed');
    const both=(a,f=x=>x)=>`${f(a[0])} → ${f(a[1])}`;
    box.innerHTML=`<h2>Biggest difference</h2><p>${esc(c.biggest_difference)}</p>`+
      `<p class="muted">${esc(fmtWhen(before.when))} → ${esc(fmtWhen(after.when))}</p><ul class="rows">`+
      [['Reached',both(c.reached,x=>esc(x).replace(' hand holds',''))],['Foot re-placements',both(c.foot_readjustments,esc)],['Climbing time',both(c.climb_seconds,x=>esc(x)+' s')]]
        .map(([l,x])=>`<li class="split"><span>${l}</span><b>${x}</b></li>`).join('')+'</ul>'+
      (c.differences.length>1?'<ul>'+c.differences.slice(1).map(d=>'<li>'+esc(d)+'</li>').join('')+'</ul>':'');
  }catch(err){box.textContent=err instanceof TypeError?"Comparing needs your computer, and it can't be reached.":'Compare failed: '+err.message;}
  box.hidden=false; reveal(box);
}
function renderHistory(){
  const list=loadHistory(), groups={};
  for(const a of list)(groups[a.problem]=groups[a.problem]||[]).push(a);
  const names=Object.keys(groups);
  $('history').innerHTML=!names.length?'<div class="card empty"><h2>No attempts yet</h2><p class="muted">Film one, check it in Coach, and it shows up here so you can compare it with the next.</p><a class="btn" href="#/coach/video">Check an attempt</a></div>'
    :names.reverse().map(n=>{
      const rows=groups[n].slice().reverse().map(a=>{const v=a.verdict||{};
        return `<li class="attempt"><label><input type="checkbox" class="hpick" data-id="${a.id}" aria-label="Pick ${esc(n)}, ${esc(fmtWhen(a.when))}">`+
          (a.thumb?`<img src="${esc(a.thumb)}" alt="">`:'<span class="ph"></span>')+
          `<span><b>${v.topped?'<span class="sent">Sent</span>':'Reached '+esc(v.reached||'?')}</b><span class="muted">${esc(fmtWhen(a.when))}</span>`+
          `<span class="muted">${v.foot_readjustments??0} foot re-placements</span></span></label>`+
          `<button type="button" class="hdel" data-id="${a.id}" aria-label="Delete this attempt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button></li>`;}).join('');
      const sent=groups[n].some(a=>a.verdict&&a.verdict.topped), k=groups[n].length;
      return `<div class="card"><div class="split"><h2>${esc(n)}</h2><span class="muted">${k} attempt${k>1?'s':''}${sent?', <b class="sent">sent</b>':''}</span></div>${ladder(groups[n])}<ul class="rows">${rows}</ul></div>`;
    }).join('');
  hbuttons();
}
// Each attempt is a column of holds, lit up to where it got. Routes of 16+ holds use plain bars.
function ladder(list){
  const tries=list.slice(-8).map(a=>({...a,h:highPoint(a.verdict)})).filter(a=>a.h&&a.h.of>0);
  if(!tries.length) return '';
  const most=Math.max(...tries.map(a=>a.h.of)), dots=most<16;
  return `<div class="ladder" role="img" aria-label="High point per attempt: ${tries.map(a=>a.verdict.topped?'sent':a.h.got+' of '+a.h.of).join(', ')}">`+
    tries.map((a,i)=>`<div class="${a.verdict.topped?'topped':''}" style="--c:${['#ff6d52','#ffc62e','#1fc0ab'][i%3]};--n:${i}"><b>${a.verdict.topped?'Sent':a.h.got}</b>`+
      (dots?Array.from({length:a.h.of},(_,k)=>`<i class="${a.h.of-k<=a.h.got?'lit':''}"></i>`).join('')
        :`<i class="bar" style="height:${130*a.h.got/a.h.of}px"></i>`)+'</div>').join('')+'</div>';
}
function showProgress(){
  renderHistory();
  const el=$('training-history');
  trainingReady.then(()=>{el.replaceChildren(); askTraining('mountHistory',el);});
}
function picked(){return [...document.querySelectorAll('.hpick:checked')].map(b=>Number(b.dataset.id));}
function hbuttons(){
  const ids=picked(), b=$('hcompare');
  b.disabled=ids.length!==2;
  $('hcompare-bar').hidden=!ids.length;
  b.textContent=ids.length===2?'Compare these two':ids.length<2?'Pick one more to compare':'Pick only two to compare';
}
$('history').addEventListener('change',e=>{if(e.target.classList.contains('hpick')) hbuttons();});
$('history').addEventListener('click',e=>{
  const d=e.target.closest('.hdel'); if(!d) return;
  const before=loadHistory();
  saveHistory(before.filter(a=>a.id!==Number(d.dataset.id))); renderHistory();
  toast('Attempt deleted.',{label:'Undo',run:()=>{saveHistory(before); renderHistory(); $('toast').hidden=true;}});
});
$('hcompare').onclick=()=>{
  const ids=picked(); if(ids.length!==2) return;
  const list=loadHistory(), pair=list.filter(a=>ids.includes(a.id)).sort((a,b)=>a.id-b.id);
  if(pair.length===2) compareInto($('hcompare-out'),pair[0],pair[1]);
};
localStorage.removeItem('lastAttempt');
route();
