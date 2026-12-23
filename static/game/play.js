// Playing a climb: the full-screen view, the four limb buttons, sounds and the result.
const GamePlay=(()=>{
const NAMES=['Left hand','Right hand','Left foot','Right foot'], LETTERS='EIFJ', KEYS={e:0,i:1,f:2,j:3,q:0,w:1,a:2,s:3};   // one finger each, and keyboards can feel E, I, F and J all at once
const HAND='<path d="M9 21c-2-2-4.600-5-5.400-7-.5-1.300 1.200-2.100 2.200-1L8 15V5.500a1.300 1.300 0 0 1 2.600 0V11 4a1.300 1.300 0 0 1 2.600 0v7-6a1.300 1.300 0 0 1 2.600 0v6.500V7.500a1.300 1.300 0 0 1 2.600 0V15c0 3-1.400 6-3.400 6z"/>';
const FOOT='<path d="M8 3h5l.5 8c.3 2 2 2.800 4.500 3.600 2.200.7 3.200 2 3.200 4.400H4.500C4 15 7.500 11 8 3zM4.500 19v2h16.700v-2"/>';

let audio=null, noiseBuffer=null;
function sound(kind){
  try{
    audio??=new (window.AudioContext||window.webkitAudioContext)(); audio.resume?.();
    const t=audio.currentTime, out=audio.createGain(); out.connect(audio.destination);
    const noise=(freq,q,vol,len,to=freq)=>{
      if(!noiseBuffer){noiseBuffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate); const d=noiseBuffer.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;}
      const n=audio.createBufferSource(), f=audio.createBiquadFilter(), g=audio.createGain(); n.buffer=noiseBuffer; f.type='bandpass'; f.frequency.setValueAtTime(freq,t); f.frequency.exponentialRampToValueAtTime(to,t+len); f.Q.value=q;
      g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+len); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t+len);
    };
    const tone=(a,b,vol,len,type='sine',at=0)=>{const o=audio.createOscillator(), g=audio.createGain(); o.type=type; o.frequency.setValueAtTime(a,t+at); o.frequency.exponentialRampToValueAtTime(b,t+at+len); g.gain.setValueAtTime(vol,t+at); g.gain.exponentialRampToValueAtTime(.001,t+at+len); o.connect(g).connect(out); o.start(t+at); o.stop(t+at+len);};
    ({grab(){noise(900,.8,.35,.09); tone(170,70,.35,.1);}, step(){noise(420,1,.3,.08); tone(110,60,.25,.09);},
      slip(){noise(2400,3,.22,.22,700);}, peck(){tone(900,500,.12,.05,'square');}, bird(){for(const i of [0,.16,.32]) tone(420,300,.08,.13,'triangle',i);},
      splash(){noise(1200,.4,.6,.8,250);}, thud(){noise(180,.7,.8,.3); tone(90,35,.6,.3);}, top(){[392,494,587,784].forEach((f,i)=>tone(f,f,.14,.35,'triangle',i*.11));}})[kind]();
  }catch{/* no sound is fine */}
}

// play({climb,image,you,paint,onEnd}): image is the photo or a canvas, you is a GameDraw.person. Resolves when the player leaves.
function play({climb,image,you,stats,paint='#4a3160',onEnd}){
  const box=document.createElement('div'); box.className='game'; box.setAttribute('role','dialog'); box.setAttribute('aria-label','Climbing game');
  box.innerHTML=`<canvas></canvas>
    <div class="game-top"><p class="game-height"><b>0.0</b> m</p><p class="game-time">0:00</p>
      <button type="button" class="icon-btn" data-close aria-label="Leave the climb"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <p class="game-tip" role="status"></p>
    <div class="game-pads">${[0,1,2,3].map(l=>`<button type="button" class="pad" data-limb="${l}" aria-label="${NAMES[l]}" style="--c:${GameDraw.LIMB[l]}">
      ${l<2?'<svg class="pump" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100"/></svg>':''}
      <svg class="limb" viewBox="0 0 24 24" aria-hidden="true"><g${l%2?'':' transform="matrix(-1 0 0 1 24 0)"'}>${l<2?HAND:FOOT}</g></svg><i></i><kbd>${LETTERS[l]}</kbd></button>`).join('')}</div>
    <div class="game-over" hidden><h2></h2><p></p><div class="actions"><button type="button" class="btn" data-again>Again</button><button type="button" class="btn secondary" data-close>Done</button></div></div>`;
  document.body.append(box); document.documentElement.classList.add('playing');
  const q=s=>box.querySelector(s), canvas=q('canvas'), pads=[...box.querySelectorAll('.pad')], tip=q('.game-tip');
  const mpw=Game.TALL/climb.size, aspect=image.height/image.width, height=aspect*mpw;   // metres per photo width
  const holds=climb.holds.map(h=>({x:h.x*mpw,y:height-h.y*mpw,r:Math.max(.035,Math.min(.22,h.r*mpw)),role:h.role}));
  const wall=GameDraw.paintWall(image,climb), draw=GameDraw.create(canvas,{climb,wall,floor:0,mpw,paint,you});
  let game, stop=false, last=0, clock=0, overShown=false, moves=0, mouse=null, paused=false;
  const touch=matchMedia('(pointer:coarse)').matches, learned=()=>{try{return localStorage.getItem('gameHeld');}catch{return null;}};

  function start(){
    game=Game.create({holds,floor:0,stats}); overShown=false; moves=0; draw.view.ready=false;
    q('.game-over').hidden=true; box.classList.remove('done');
    paused=false; fingers.clear(); down.clear(); clearTimeout(say.t); tip.textContent=touch?'Hold both hands to start.':'Hold E and I to start.'; pads.forEach((p,i)=>p.classList.toggle('hint',i<2));
    if(play.debug) window.gameNow=game;
  }
  const say=(text,secs=2.2)=>{tip.textContent=text; clearTimeout(say.t); say.t=setTimeout(()=>tip.textContent='',secs*1000);};
  function events(list){
    for(const e of list){
      const m=game.limbs[e.limb];
      if(e.type==='start'){tip.textContent=''; pads.forEach(p=>p.classList.remove('hint')); if(!learned()){say(touch?'Lift a thumb and press again to reach.':'Let go of I and hold it again to reach.',8); pads[1].classList.add('hint');}}
      else if(e.type==='grab'){sound(e.limb<2?'grab':'step'); draw.burst('chalk',m.x,m.y,e.limb<2?9:4); moves++;
        if(e.fall) say('Caught it!'); else if(!learned()) lesson(e.limb);}
      else if(e.type==='smear') sound('step');
      else if(e.type==='slip'){sound('slip'); if(e.why==='pump') say('Your arm gave out. Rest on both hands.'); else if(e.why==='cut'&&!learned()) say('Your foot came off. Step it up.',3);}
      else if(e.type==='bird'){sound('bird');}
      else if(e.type==='peck'){sound('peck'); draw.burst('feather',game.bird.x,game.bird.y,2); say('Reach at the pigeon to scare it.');}
      else if(e.type==='scared') draw.burst('feather',game.bird.x,game.bird.y,6);
      else if(e.type==='over') sound(e.how==='top'?'top':e.how==='water'?'splash':'thud');
      if(e.type==='over'){draw.shake(e.how==='fell'?1:0); if(e.how==='water') draw.burst('drop',game.chest().x,game.water.y,40);
        if(e.how==='top') for(const l of [0,1]) draw.burst('chalk',game.limbs[l].x,game.limbs[l].y,40);}
    }
  }
  function lesson(limb){
    pads.forEach(p=>p.classList.remove('hint'));
    if(moves===1){say(touch?'Now a foot. Slide a thumb down onto it.':'Now a foot. Press F or J, and keep holding it.',7); pads[limb%2?2:3].classList.add('hint');}
    else if(moves===2) say('One arm lasts under 3 seconds. Rest on both hands and feet.',6);
    else if(moves===4) say(touch?'While reaching, drag to choose the hold.':'While reaching, point at a hold to choose it.',5);
    else if(moves===6){say('Keep moving. The water is rising.',4); try{localStorage.setItem('gameHeld','1');}catch{}}
  }
  const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
  function finish(){
    overShown=true; tip.textContent=''; const top=game.over==='top', panel=q('.game-over'), best=onEnd?.({topped:top,time:game.overAt,height:game.best})||{};
    q('.game-over h2').textContent=top?(best.first?'Flash':'Sent'):game.over==='water'?'Soaked':'Splat';
    q('.game-over p').textContent=top?`${time(game.overAt)}${best.record?', your best yet':best.time?`. Your best is ${time(best.time)}`:''}`:`You got to ${game.best.toFixed(1)} m${best.height>game.best+.05?`. Your best is ${best.height.toFixed(1)} m`:''}`;
    panel.hidden=false; box.classList.add('done');
  }
  function frame(now){
    if(stop) return;
    const dt=Math.min(.05,(now-last)/1000||.016); last=now; tick(dt); requestAnimationFrame(frame);
  }
  function tick(dt){
    clock+=dt; if(!paused) events(game.update(dt));
    draw.frame(game,dt,q('.game-pads').offsetHeight||q('.game-over').offsetHeight-60,clock);
    q('.game-height b').textContent=Math.max(0,game.over?game.best:Math.max(game.limbs[0].y,game.limbs[1].y)).toFixed(1); q('.game-time').textContent=time(game.over?game.overAt:game.time);
    pads.forEach((p,l)=>{const m=game.limbs[l]; p.classList.toggle('held',game.started?!!m.grip:m.held); p.classList.toggle('reach',m.reach); p.classList.toggle('loose',!m.grip&&!m.reach);
      if(l<2){p.style.setProperty('--pump',(m.pump*100).toFixed(0)); p.classList.toggle('tired',m.pump<.3);}});
    if(game.over&&!overShown&&(game.after=(game.after||0)+dt)>(game.over==='top'?.9:.7)) finish();
  }

  // ---------- buttons: hold to reach and to stay on, drag to aim, let go to come off. Each finger has its own.
  // Two thumbs can't hold four buttons, so on a touch screen a foot stays where you step it: tap it, or slide a thumb
  // down onto it from the hand above, which keeps the hand on. On a keyboard all four are held, once you first press them.
  const fingers=new Map(), down=new Set();   // down: the limbs whose button is really held
  const hold=l=>{down.add(l); if(paused) resume(); else game.press(l);};
  const free=l=>{down.delete(l); if(!paused) game.release(l);};
  // A call, a notification or another window takes the fingers away: that shouldn't drop you. Everything waits until your hands are back.
  function pause(){
    down.clear(); fingers.clear(); arrows.clear(); pads.forEach(settle);
    if(!game.started){for(const l of [0,1,2,3]) game.release(l);} else if(!game.over&&!paused){paused=true; clearTimeout(say.t); tip.textContent='Paused. Hold on again to go on.';}
  }
  function resume(){
    if([0,1].some(l=>game.limbs[l].held&&!down.has(l))) return;
    paused=false; tip.textContent=''; last=performance.now();
    for(const m of game.limbs) if(down.has(m.l)) game.press(m.l); else if(m.held){m.stay=true; game.release(m.l);}
  }
  const settle=p=>{p.classList.remove('aiming'); p.style.removeProperty('--dx'); p.style.removeProperty('--dy');};
  const inside=(p,e)=>{const b=p.getBoundingClientRect(); return e.clientX>b.left-14&&e.clientX<b.right+14&&e.clientY>b.top+8&&e.clientY<b.bottom+40;};
  const step=l=>{if(!paused){pads[l].classList.remove('hint'); game.step(l);}};
  pads.forEach((p,l)=>{
    p.onpointerdown=e=>{e.preventDefault(); if(fingers.has(l)) return; try{p.setPointerCapture(e.pointerId);}catch{} fingers.set(l,{id:e.pointerId,x:e.clientX,y:e.clientY}); p.classList.remove('hint'); if(l<2) hold(l); else step(l);};
    p.onpointermove=e=>{const f=fingers.get(l), m=game.limbs[l]; if(f?.id!==e.pointerId) return;
      if(l<2&&!m.reach){   // holding on: the thumb may step the foot below
        settle(p); f.x=e.clientX; f.y=e.clientY; const on=inside(pads[l+2],e); if(on&&!f.on) step(l+2); f.on=on; return;
      }
      const dx=e.clientX-f.x, dy=e.clientY-f.y, d=Math.hypot(dx,dy), k=Math.min(1,d/64)/(d||1);
      p.style.setProperty('--dx',dx*k*30+'px'); p.style.setProperty('--dy',dy*k*30+'px'); p.classList.toggle('aiming',d>16);
      if(d>16) game.aim(l,{x:dx*k,y:-dy*k}); else if(m.aim) game.aim(l,null);};
    p.onpointerup=e=>{if(fingers.get(l)?.id!==e.pointerId) return; fingers.delete(l); settle(p); if(l<2) free(l); else game.aim(l,null);};
    p.onpointercancel=e=>{if(fingers.get(l)?.id===e.pointerId) pause();}; p.oncontextmenu=e=>e.preventDefault();
    p.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});   // no magnifier under a resting thumb
  });
  // On a computer: E I F J (or Q W A S) for the limbs. Arrow keys aim, and so does pointing at a hold.
  const arrows=new Set();
  const steer=()=>{
    const x=arrows.has('ArrowRight')-arrows.has('ArrowLeft'), y=arrows.has('ArrowUp')-arrows.has('ArrowDown'), d=Math.hypot(x,y);
    const over=mouse&&game.holds.find(h=>Math.hypot(h.x-mouse.x,h.y-mouse.y)<h.r+.08);
    for(const m of game.limbs) if(m.reach&&!fingers.has(m.l)) game.aim(m.l,d?{x:x/d,y:y/d}:over&&!(m.l<2&&over.role==='foot')&&over!==m.last?{point:{x:over.x,y:over.y}}:null);
  };
  const key=e=>{
    const l=KEYS[e.key.toLowerCase()], pressed=e.type==='keydown';
    if(e.key==='Escape'&&pressed){close(); return;}
    if(e.key.startsWith('Arrow')){e.preventDefault(); arrows[pressed?'add':'delete'](e.key); steer(); return;}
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
