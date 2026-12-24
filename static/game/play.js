// Playing a climb: the full-screen view, a button per hand and one to pull in, sounds and the result.
const GamePlay=(()=>{
const NAMES=['Left hand','Right hand'], LETTERS='EI', KEYS={e:0,i:1,q:0,w:1};
const HAND='<path d="M9 21c-2-2-4.600-5-5.400-7-.5-1.300 1.200-2.100 2.200-1L8 15V5.500a1.300 1.300 0 0 1 2.600 0V11 4a1.300 1.300 0 0 1 2.600 0v7-6a1.300 1.300 0 0 1 2.600 0v6.500V7.500a1.300 1.300 0 0 1 2.600 0V15c0 3-1.400 6-3.400 6z"/>';
const PULL='<path d="M5 14l7-7 7 7M5 20l7-7 7 7"/>';

let audio=null, noiseBuffer=null;
function sound(kind,...how){
  try{
    audio??=new (window.AudioContext||window.webkitAudioContext)(); audio.resume?.();
    const t=audio.currentTime, out=audio.createGain(); out.connect(audio.destination);
    const noise=(freq,q,vol,len,to=freq)=>{
      if(!noiseBuffer){noiseBuffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate); const d=noiseBuffer.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;}
      const n=audio.createBufferSource(), f=audio.createBiquadFilter(), g=audio.createGain(); n.buffer=noiseBuffer; f.type='bandpass'; f.frequency.setValueAtTime(freq,t); f.frequency.exponentialRampToValueAtTime(to,t+len); f.Q.value=q;
      g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+len); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t+len);
    };
    const tone=(a,b,vol,len,type='sine',at=0)=>{const o=audio.createOscillator(), g=audio.createGain(); o.type=type; o.frequency.setValueAtTime(a,t+at); o.frequency.exponentialRampToValueAtTime(b,t+at+len); g.gain.setValueAtTime(vol,t+at); g.gain.exponentialRampToValueAtTime(.001,t+at+len); o.connect(g).connect(out); o.start(t+at); o.stop(t+at+len);};
    ({grab(){noise(900,.8,.35,.09); tone(170,70,.35,.1);}, pull(){noise(300,1.2,.16,.2,520);},
      breath(hard,out){noise(out?620:950,1.1,.03+.1*hard,out?.5:.34,out?320:1250);}, heart(){tone(62,38,.4,.12); tone(58,36,.28,.12,'sine',.17);}, slip(){noise(2400,3,.22,.22,700);}, peck(){tone(900,500,.12,.05,'square');}, bird(){for(const i of [0,.16,.32]) tone(420,300,.08,.13,'triangle',i);},
      splash(){noise(1200,.4,.6,.8,250);}, thud(){noise(180,.7,.8,.3); tone(90,35,.6,.3);}, top(){[392,494,587,784].forEach((f,i)=>tone(f,f,.14,.35,'triangle',i*.11));}})[kind](...how);
  }catch{/* no sound is fine */}
}

// play({climb,image,you,ghost,paint,stats,onEnd}): image is the photo or a canvas, you is a GameDraw.person.
// ghost: {name,run,look}, a run as onEnd gives it, and look is a person when it isn't you. Resolves when the player leaves.
// A run is where the body was ten times a second, in whole centimetres: four torso points, two hands and two feet.
const STEP=.1, LONGEST=180;
function replay(run,t){
  const n=run.d.length/16, k=Math.min(n-1,t/STEP), i=Math.floor(k), f=k-i, j=Math.min(n-1,i+1), at=p=>{const v=q=>(run.d[i*16+q]*(1-f)+run.d[j*16+q]*f)/100; return {x:v(p*2),y:v(p*2+1)};};
  const body=[0,1,2,3].map(p=>({...at(p)})); for(const p of body){p.px=p.x; p.py=p.y;}
  const mid=(p,q)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
  return {body,limbs:[4,5,6,7].map((p,l)=>({l,...at(p),grip:l<2,pump:1})),chest:()=>mid(body[0],body[1]),hips:()=>mid(body[2],body[3]),ended:t>(n-1)*STEP};
}

function play({climb,image,you,ghost,stats,paint='#4a3160',onEnd}){
  const box=document.createElement('div'); box.className='game'; box.setAttribute('role','dialog'); box.setAttribute('aria-label','Climbing game');
  box.innerHTML=`<canvas></canvas>
    <div class="game-dark"></div>
    <div class="game-top"><p class="game-height"><b>0.0</b> m</p><p class="game-time">0:00</p>
      <button type="button" class="icon-btn" data-close aria-label="Leave the climb"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <p class="game-tip" role="status"></p>
    <div class="game-pads">${[0,1].map(l=>`<button type="button" class="pad" data-limb="${l}" aria-label="${NAMES[l]}" style="--c:${GameDraw.LIMB[l]}">
      ${'<svg class="pump" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100"/></svg>'}
      <svg class="limb" viewBox="0 0 24 24" aria-hidden="true"><g${l%2?'':' transform="matrix(-1 0 0 1 24 0)"'}>${HAND}</g></svg><i></i><kbd>${LETTERS[l]}</kbd></button>`).join('')}
      <button type="button" class="pad-pull"><svg viewBox="0 0 24 24" aria-hidden="true">${PULL}</svg>Pull in<kbd>Space</kbd></button></div>
    <div class="game-over" hidden><h2></h2><p></p><div class="actions"><button type="button" class="btn" data-again>Again</button><button type="button" class="btn secondary" data-close>Done</button></div></div>`;
  document.body.append(box); document.documentElement.classList.add('playing');
  const q=s=>box.querySelector(s), canvas=q('canvas'), pads=[...box.querySelectorAll('.pad')], bar=q('.pad-pull'), tip=q('.game-tip');
  // A climber too small for the biggest gap (a climb from when legs helped) grows until it can be reached.
  const mpw=Game.TALL/Math.max(climb.size,Game.bottleneck(climb.holds)/.48), aspect=image.height/image.width, height=aspect*mpw;   // metres per photo width
  const holds=climb.holds.map(h=>({x:h.x*mpw,y:height-h.y*mpw,r:Math.max(.035,Math.min(.22,h.r*mpw)),role:h.role}));
  const wall=GameDraw.paintWall(image,climb), draw=GameDraw.create(canvas,{climb,wall,floor:0,mpw,paint,you});
  let game, stop=false, last=0, clock=0, overShown=false, moves=0, pulls=0, slips=0, mouse=null, paused=false, run=[], danger=0, breath=0, beat=0;
  const dark=q('.game-dark'), calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const touch=matchMedia('(pointer:coarse)').matches, learned=()=>{try{return localStorage.getItem('gamePulled');}catch{return null;}};

  function start(){
    game=Game.create({holds,floor:0,stats}); overShown=false; moves=0; pulls=0; slips=0; run=[]; danger=0; draw.view.ready=false;
    q('.game-over').hidden=true; box.classList.remove('done');
    paused=false; fingers.clear(); down.clear(); pullers.clear(); clearTimeout(say.t); tip.textContent=touch?'Hold both hands to start.':'Hold E and I to start.'; pads.forEach((p,i)=>p.classList.add('hint'));
    if(play.debug) window.gameNow=game;
  }
  const say=(text,secs=2.2)=>{tip.textContent=text; clearTimeout(say.t); say.t=setTimeout(()=>tip.textContent='',secs*1000);};
  function events(list){
    for(const e of list){
      const m=game.limbs[e.limb];
      if(e.type==='start'){tip.textContent=''; pads.forEach(p=>p.classList.remove('hint')); if(!learned()){say(touch?'Slide a thumb down to pull in.':'Hold Space to pull in.',12); bar.classList.add('hint');}}
      else if(e.type==='pull'){sound('pull'); if(!learned()&&!moves&&!pulls++) {bar.classList.remove('hint'); say(touch?'Keep pulling. Lift the other thumb and press it again to reach.':'Keep pulling. Let go of I and hold it again to reach.',12); pads[1].classList.add('hint');}}
      else if(e.type==='grab'){sound('grab'); draw.burst('chalk',m.x,m.y,9); moves++;
        if(e.fall) say('Caught it!'); else if(!learned()) lesson();}
      else if(e.type==='slip'){sound('slip'); if(e.why==='pump') slips++, say('Your arm gave out. Rest on two straight arms.');}
      else if(e.type==='bird'){sound('bird');}
      else if(e.type==='peck'){sound('peck'); draw.burst('feather',game.bird.x,game.bird.y,2); say('Reach at the pigeon to scare it.');}
      else if(e.type==='scared') draw.burst('feather',game.bird.x,game.bird.y,6);
      else if(e.type==='over') sound(e.how==='top'?'top':e.how==='water'?'splash':'thud');
      if(e.type==='over'){draw.shake(e.how==='fell'?1:0); if(e.how==='water') draw.burst('drop',game.chest().x,game.water.y,40);
        if(e.how==='top') for(const l of [0,1]) draw.burst('chalk',game.limbs[l].x,game.limbs[l].y,40);}
    }
  }
  function lesson(){
    pads.forEach(p=>p.classList.remove('hint'));
    if(moves===1) say(touch?'Slide back up. Hanging on two straight arms is a rest.':'Let Space go. Hanging on two straight arms is a rest.',7);
    else if(moves===2) say('One arm lasts under 3 seconds, and pulling costs more.',6);
    else if(moves===4) say(touch?'While reaching, drag to choose the hold.':'While reaching, point at a hold to choose it.',5);
    else if(moves===6){say('Keep moving. The water is rising.',4); try{localStorage.setItem('gamePulled','1');}catch{}}
  }
  const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
  function finish(){
    overShown=true; tip.textContent=''; const top=game.over==='top', panel=q('.game-over'), best=onEnd?.({topped:top,time:game.overAt,height:game.best,slips,run:{d:run}})||{}; ghost=best.ghost||ghost;
    q('.game-over h2').textContent=top?(best.first?'Flash':'Sent'):game.over==='water'?'Soaked':'Splat';
    q('.game-over p').textContent=best.note||(top?`${time(game.overAt)}${best.record?', your best yet':best.time?`. Your best is ${time(best.time)}`:''}`:`You got to ${game.best.toFixed(1)} m${best.height>game.best+.05?`. Your best is ${best.height.toFixed(1)} m`:''}`);
    panel.hidden=false; box.classList.add('done');
  }
  function frame(now){
    if(stop) return;
    const dt=Math.min(.05,(now-last)/1000||.016); last=now; tick(dt); requestAnimationFrame(frame);
  }
  function tick(dt){
    clock+=dt; if(!paused) events(game.update(dt));
    if(game.started&&!game.over&&game.time<LONGEST&&run.length/16<=game.time/STEP) for(const p of [...game.body,...game.limbs]) run.push(Math.round(p.x*100),Math.round(p.y*100));
    let other=null;
    if(ghost?.run?.d?.length>=16){other=replay(ghost.run,game.over?game.overAt:game.time); Object.assign(other,{name:ghost.name,look:ghost.look,you:game.chest().y,show:other.ended?Math.max(0,1-(game.time-ghost.run.d.length/16*STEP)):1}); if(!other.show) other=null;}
    draw.frame(game,dt,q('.game-pads').offsetHeight||q('.game-over').offsetHeight-60,clock,other);
    tired(dt);
    q('.game-height b').textContent=Math.max(0,game.over?game.best:Math.max(game.limbs[0].y,game.limbs[1].y)).toFixed(1); q('.game-time').textContent=time(game.over?game.overAt:game.time);
    pads.forEach((p,l)=>{const m=game.limbs[l]; p.classList.toggle('held',game.started?!!m.grip:m.held); p.classList.toggle('reach',m.reach); p.classList.toggle('loose',!m.grip&&!m.reach);
      p.style.setProperty('--pump',(m.pump*100).toFixed(0)); p.classList.toggle('tired',m.pump<.3);}); bar.classList.toggle('held',game.pulling);
    if(game.over&&!overShown&&(game.after=(game.after||0)+dt)>(game.over==='top'?.9:.7)) finish();
  }

  // Tiredness you can feel: harder breathing, and just before an arm gives out the edges go dark and the wall blurs.
  function tired(dt){
    const arms=game.limbs.filter(m=>m.l<2&&m.grip), low=arms.length?Math.min(...arms.map(m=>m.pump)):1, using=arms.length===1||game.pulling;
    const want=game.over||paused||!using?0:Math.max(0,Math.min(1,(.42-low)/.36)); danger+=(want-danger)*(1-Math.exp(-dt*(want>danger?9:4)));
    dark.style.opacity=danger.toFixed(2); canvas.style.filter=!calm&&danger>.45?`blur(${((danger-.45)*5).toFixed(1)}px)`:'';
    if(game.over||paused||!game.started) return;
    const worn=1-Math.min(game.limbs[0].pump,game.limbs[1].pump);
    breath-=dt*(.7+worn*1.7); if(breath<=0){breath+=1; tired.out=!tired.out; if(worn>.35) sound('breath',worn,tired.out);}
    beat-=dt; if(danger>.35&&beat<=0){beat=.62-danger*.2; sound('heart');}
  }

  // ---------- buttons: hold to reach and to stay on, drag to aim, let go to come off. Each finger has its own.
  // Two thumbs are busy holding on, so the pull bar lies right under both hands: slide a gripping thumb down onto it,
  // or press it with another finger. On a keyboard it is the space bar.
  const pullers=new Set(), pulling=(who,on)=>{pullers[on?'add':'delete'](who); if(!paused) game.pull(pullers.size>0);};
  const fingers=new Map(), down=new Set();   // down: the limbs whose button is really held
  const hold=l=>{down.add(l); if(paused) resume(); else game.press(l);};
  const free=l=>{down.delete(l); if(!paused) game.release(l);};
  // A call, a notification or another window takes the fingers away: that shouldn't drop you. Everything waits until your hands are back.
  function pause(){
    down.clear(); fingers.clear(); arrows.clear(); pullers.clear(); game.pull(false); pads.forEach(settle);
    if(!game.started){for(const l of [0,1]) game.release(l);} else if(!game.over&&!paused){paused=true; clearTimeout(say.t); tip.textContent='Paused. Hold on again to go on.';}
  }
  function resume(){
    if([0,1].some(l=>game.limbs[l].held&&!down.has(l))) return;
    paused=false; tip.textContent=''; last=performance.now();
    for(const m of game.limbs) if(down.has(m.l)) game.press(m.l);
    game.pull(pullers.size>0);
  }
  const settle=p=>{p.classList.remove('aiming'); p.style.removeProperty('--dx'); p.style.removeProperty('--dy');};
  const inside=e=>e.clientY>bar.getBoundingClientRect().top+4;
  pads.forEach((p,l)=>{
    p.onpointerdown=e=>{e.preventDefault(); if(fingers.has(l)) return; try{p.setPointerCapture(e.pointerId);}catch{} fingers.set(l,{id:e.pointerId,x:e.clientX,y:e.clientY}); p.classList.remove('hint'); hold(l);};
    p.onpointermove=e=>{const f=fingers.get(l), m=game.limbs[l]; if(f?.id!==e.pointerId) return;
      if(!m.reach){   // holding on: the thumb may slide down and pull. One that aimed down there has to leave first.
        settle(p); const on=inside(e); if(f.aimed){f.aimed=false; f.wait=on;} if(!on) f.wait=false;
        f.x=e.clientX; f.y=e.clientY; pulling('thumb'+l,on&&!f.wait); return;
      }
      f.aimed=true; pulling('thumb'+l,false);
      const dx=e.clientX-f.x, dy=e.clientY-f.y, d=Math.hypot(dx,dy), k=Math.min(1,d/64)/(d||1);
      p.style.setProperty('--dx',dx*k*30+'px'); p.style.setProperty('--dy',dy*k*30+'px'); p.classList.toggle('aiming',d>16);
      if(d>16) game.aim(l,{x:dx*k,y:-dy*k}); else if(m.aim) game.aim(l,null);};
    p.onpointerup=e=>{if(fingers.get(l)?.id!==e.pointerId) return; fingers.delete(l); settle(p); pulling('thumb'+l,false); free(l);};
    p.onpointercancel=e=>{if(fingers.get(l)?.id===e.pointerId) pause();}; p.oncontextmenu=e=>e.preventDefault();
    p.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});   // no magnifier under a resting thumb
  });
  bar.onpointerdown=e=>{e.preventDefault(); try{bar.setPointerCapture(e.pointerId);}catch{} pulling(e.pointerId,true);};
  bar.onpointerup=e=>pulling(e.pointerId,false); bar.onpointercancel=e=>{if(pullers.has(e.pointerId)) pause();}; bar.oncontextmenu=e=>e.preventDefault();
  bar.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
  // On a computer: E and I (or Q and W) for the hands, space or shift to pull in. Arrow keys aim, and so does pointing at a hold.
  const arrows=new Set();
  const steer=()=>{
    const x=arrows.has('ArrowRight')-arrows.has('ArrowLeft'), y=arrows.has('ArrowUp')-arrows.has('ArrowDown'), d=Math.hypot(x,y);
    const over=mouse&&game.holds.find(h=>Math.hypot(h.x-mouse.x,h.y-mouse.y)<h.r+.08);
    for(const m of game.limbs) if(m.reach&&!fingers.has(m.l)) game.aim(m.l,d?{x:x/d,y:y/d}:over&&over.role!=='foot'&&over!==m.last?{point:{x:over.x,y:over.y}}:null);
  };
  const key=e=>{
    const l=KEYS[e.key.toLowerCase()], pressed=e.type==='keydown';
    if(e.key==='Escape'&&pressed){close(); return;}
    if(e.key.startsWith('Arrow')){e.preventDefault(); arrows[pressed?'add':'delete'](e.key); steer(); return;}
    if(e.key===' '||e.key==='Shift'){if(game.over) return; e.preventDefault(); if(!e.repeat) pulling(e.key,pressed); return;}
    if(l===undefined||e.repeat||pressed&&(e.metaKey||e.ctrlKey)) return;
    if(pressed){hold(l); pads[l].classList.remove('hint'); steer();} else free(l);
  };
  canvas.onpointermove=e=>{if(e.pointerType==='mouse'){mouse=draw.toWorld(e.clientX,e.clientY); steer();}};
  const resize=()=>{draw.resize(); draw.view.safe=parseFloat(getComputedStyle(q('.game-top')).paddingTop)||0;};
  const hidden=()=>{if(document.hidden) pause();};
  let done; const left=new Promise(r=>done=r);
  function close(){
    if(stop) return; stop=true; removeEventListener('keydown',key); removeEventListener('keyup',key); removeEventListener('resize',resize); removeEventListener('blur',pause); document.removeEventListener('visibilitychange',hidden);
    clearTimeout(say.t); box.remove(); document.documentElement.classList.remove('playing'); done();
  }
  addEventListener('keydown',key); addEventListener('keyup',key); addEventListener('resize',resize); addEventListener('blur',pause); document.addEventListener('visibilitychange',hidden);
  box.querySelectorAll('[data-close]').forEach(b=>b.onclick=close); q('[data-again]').onclick=start;
  resize(); start(); if(!play.debug) requestAnimationFrame(t=>{last=t; frame(t);});
  return {left,close,tick,get game(){return game;}};
}
return {play};
})();
