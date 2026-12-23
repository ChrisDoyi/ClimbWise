// The climbing game's physics. No drawing and no DOM, so tests can play it (tests/game.test.mjs).
//
// Units are metres and seconds, y points up, and the climber is always 1.75 m tall.
// The body is a box of four points (shoulders and hips) plus two hands and two feet, moved with Verlet
// integration. Arms and legs are ropes with a longest and a shortest length; the drawing adds elbows and knees.
// A limb that grips is pinned to its hold. Holding a limb's button lets go and reaches; releasing it grabs.
// The gripping limbs pull and push the body towards the reach, but only as hard as those limbs could:
// with both feet on you can move slowly and precisely, on one arm you can only hang and swing.
const Game=(()=>{
const LH=0, RH=1, LF=2, RF=3;
const ARM=.62, LEG=.87, SHOULDER=.18, HIP=.115, TORSO=.5;
const G=9.8, DT=1/120, ITER=14;
const hand=l=>l<2, side=l=>l%2?1:-1;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const len=(x,y)=>Math.hypot(x,y);
const dist=(a,b)=>len(a.x-b.x,a.y-b.y);

// Hold: {x,y,r,role} with role 'hand' | 'start' | 'finish' | 'foot'.
// How far each hold is from the finish, over the smallest gaps that still connect it. Reaching follows this,
// so a route that goes sideways or down for a move works too.
function rank(holds){
  const hands=holds.filter(h=>h.role!=='foot'), ends=hands.filter(h=>h.role==='finish');
  const gap=bottleneck(holds)*1.1+.05;
  for(const h of holds) h.rank=Infinity;
  for(const h of ends) h.rank=0;
  const left=new Set(hands);
  while(left.size){
    let at=null; for(const h of left) if(!at||h.rank<at.rank) at=h;
    left.delete(at);
    if(at.rank===Infinity) break;
    for(const h of left){const d=dist(h,at); if(d<=Math.max(gap,.8)) h.rank=Math.min(h.rank,at.rank+d+.15);}
  }
}
// The biggest gap you can't avoid between a start hold and the finish.
function bottleneck(holds){
  const hands=holds.filter(h=>h.role!=='foot'), starts=hands.filter(h=>h.role==='start');
  const reach=new Map(hands.map(h=>[h,starts.includes(h)?0:Infinity])), left=new Set(hands);
  let worst=0;
  while(left.size){
    let at=null; for(const h of left) if(!at||reach.get(h)<reach.get(at)) at=h;
    left.delete(at);
    if(reach.get(at)===Infinity) return worst;
    if(at.role==='finish') return reach.get(at);
    worst=reach.get(at);
    for(const h of left) reach.set(h,Math.min(reach.get(h),Math.max(reach.get(at),dist(h,at))));
  }
  return worst;
}

function create({holds,floor=0,top=null,water=true,bird=true,random=Math.random}){
  holds=holds.map((h,i)=>({role:'hand',...h,i}));
  rank(holds);
  const starts=holds.filter(h=>h.role==='start').sort((a,b)=>a.x-b.x);
  const s0=starts[0]||holds[0], s1=starts.at(-1)||s0;
  const g={holds,floor,top:top??Math.max(...holds.map(h=>h.y))+1,time:0,started:false,over:null,events:[],
    water:{on:water,y:floor-.9},bird:bird?{state:'away',wait:16+random()*8,x:0,y:0,t:0}:null};
  const cx=(s0.x+s1.x)/2, cy=Math.max((s0.y+s1.y)/2-.4,floor+.75);
  const pt=(x,y,w)=>({x,y,px:x,py:y,w});
  const b=g.body=[pt(cx-SHOULDER,cy,1),pt(cx+SHOULDER,cy,1),pt(cx-HIP,cy-TORSO,1),pt(cx+HIP,cy-TORSO,1)];
  const STIFF=[[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]].map(([i,j])=>[b[i],b[j],dist(b[i],b[j])]);
  const limbs=g.limbs=[0,1,2,3].map(l=>({...pt(cx+side(l)*.2,cy+(hand(l)?.3:-1.1),hand(l)?6:4),l,hold:null,smear:false,
    grip:null,held:false,aim:null,target:null,ready:false,pump:1,load:0,slip:0,late:0,since:0}));
  const chest=()=>({x:(b[0].x+b[1].x)/2,y:(b[0].y+b[1].y)/2});
  const hips=()=>({x:(b[2].x+b[3].x)/2,y:(b[2].y+b[3].y)/2});
  const root=l=>b[l];   // shoulders are 0 and 1, hips 2 and 3, the same order as the limbs
  const on=l=>!!limbs[l].grip;
  const emit=(type,data={})=>g.events.push({type,...data});

  function attach(m,hold){
    const d=hold?dist(m,hold):0, k=hold&&d>hold.r*.8?hold.r*.8/d:1;
    m.hold=hold; m.smear=!hold; m.grip=hold?{x:hold.x+(m.x-hold.x)*k,y:hold.y+(m.y-hold.y)*k}:{x:m.x,y:m.y};
    // two limbs on one hold sit side by side
    if(hold) for(const o of limbs) if(o!==m&&o.hold===hold&&len(o.grip.x-m.grip.x,o.grip.y-m.grip.y)<.09)
      m.grip.x=o.grip.x+(m.l%2===o.l%2?(m.x<o.x?-1:1):side(m.l))*.1;
    m.since=m.tense=0; m.late=0; m.ready=false; m.target=null;
  }
  function drop(m){m.hold=null; m.grip=null; m.smear=false;}

  // ---------- what a limb reaches for
  const taken=(h,m)=>limbs.some(o=>o!==m&&o.hold===h);
  function pick(m){
    const c=chest(), hp=hips();
    if(m.aim){   // steered: the hold closest to where you point
      const r=root(m.l), R=(hand(m.l)?ARM+.42:LEG+.1);
      const p=m.aim.point||{x:r.x+m.aim.x*R,y:r.y+m.aim.y*R};
      let best=null, bd=m.aim.point?.2:.42;
      for(const h of holds){if(hand(m.l)&&h.role==='foot') continue; const d=dist(h,p)-h.r*.5; if(d<bd){bd=d; best=h;}}
      return best?{hold:best}:{x:p.x,y:p.y};
    }
    if(hand(m.l)) return nextHand(m,true);
    // A foot goes under the hips, or as high as the next hand hold needs it. With no hold there it presses on the bare wall.
    const slow=[limbs[0],limbs[1]].sort((p,q)=>(q.last?.rank??9)-(p.last?.rank??9))[0], next=nextHand(slow,false).hold;
    const need=next?next.y-(LEG+TORSO+ARM-.32):-Infinity;
    const want={x:hp.x+side(m.l)*.2,y:clamp(need,hp.y-.5,hp.y-.08)}, o=limbs[5-m.l];
    let best=null, bs=-.66;
    for(const h of holds){
      if(h.y>hp.y+.22||len(h.x-hp.x,h.y-hp.y)>LEG+.02) continue;
      const s=-dist(h,want)-(o.hold===h?.16:0)-(limbs[0].hold===h||limbs[1].hold===h?.25:0)-(h===m.last?.1:0)
        -clamp((need-h.y)*2,0,1)+(h.role==='foot'?.05:0);
      if(s>bs){bs=s; best=h;}
    }
    return best?{hold:best}:{x:want.x,y:Math.max(want.y,floor+.02)};
  }
  function nextHand(m,mindFeet){
    const c=chest(), o=limbs[1-m.l], from=m.last||o.hold, feet=mindFeet?[2,3].filter(on).map(l=>limbs[l].grip):[];
    const over=h=>feet.length?Math.max(0,Math.min(...feet.map(f=>dist(f,h)))-(LEG+TORSO+ARM-.2)):0;   // out of reach until a foot moves up
    let best=null, bs=-Infinity;
    for(const h of holds){
      if(h.role==='foot'||h.rank===Infinity) continue;
      const d=on(o.l)?dist(h,o.grip):dist(h,c)+.5;
      if(d>1.5) continue;
      const gain=(from?from.rank:4)-h.rank, cross=on(o.l)?Math.max(0,-side(m.l)*(h.x-o.grip.x)-.1):0;
      if(gain<=.01) continue;
      const s=gain-Math.max(0,d-.85)*1.8-cross*1.1-(taken(h,m)&&h.role!=='finish'?.12:0)-(over(h)?1+over(h):0);
      if(s>bs){bs=s; best=h;}
    }
    if(!best) best=from||null;   // nowhere better: back to where it was
    return best?{hold:best}:{x:c.x+side(m.l)*.25,y:c.y+.75};
  }

  // ---------- the buttons
  g.press=l=>{
    const m=limbs[l]; if(g.over||m.held) return;
    if(!g.started){g.started=true; emit('start');}
    m.held=true; m.last=m.hold||m.last; if(m.grip) emit('release',{limb:l});
    drop(m); m.since=0; m.target=pick(m); m.late=0; m.ready=false;
  };
  g.aim=(l,v)=>{   // v: {x,y} of length up to 1, {point:{x,y}} on the wall, or null to choose by itself
    const m=limbs[l]; m.aim=v; if(m.held) m.target=pick(m);
  };
  g.release=l=>{const m=limbs[l]; if(!m.held) return; m.held=m.ready=false; m.aim=null; m.late=.22; tryGrab(m);};
  const nearest=m=>{
    let best=null, bd=.075;
    for(const h of holds){if(hand(m.l)&&h.role==='foot') continue; const d=dist(h,m)-h.r-(m.target?.hold===h?.03:0); if(d<bd){bd=d; best=h;}}
    return best;
  };
  function tryGrab(m){
    if(g.over||m.slip>0) return false;
    const h=nearest(m), r=root(m.l);
    if(h){
      attach(m,h); m.last=h; emit('grab',{limb:m.l,hold:h.i,fall:airborne()}); return true;
    }
    if(!hand(m.l)&&(on(0)||on(1))&&dist(m,r)<LEG&&m.y<r.y-.1&&m.y>g.water.y){attach(m,null); emit('smear',{limb:m.l}); return true;}
    return false;
  }
  const airborne=()=>limbs.filter(m=>m.grip).length<=1&&len(b[0].x-b[0].px,b[0].y-b[0].py)/DT>2.2;
  function lose(m,why){if(!m.grip) return; drop(m); m.slip=why==='pump'?.9:.35; emit('slip',{limb:m.l,why});}

  // ---------- one step
  let push=0;
  function step(){
    const dt=DT; if(g.started&&!g.over) g.time+=dt;
    const c=chest(), hp=hips(), hands=[0,1].filter(on);
    let feet=[2,3].filter(on);
    const vx=(b[0].x-b[0].px+b[1].x-b[1].px)/2/dt, vy=(b[0].y-b[0].py+b[1].y-b[1].py)/2/dt;
    for(const m of limbs){m.since+=dt; m.slip=Math.max(0,m.slip-dt);}

    // How much body weight the gripping limbs can carry or push with.
    const solid=l=>limbs[l].smear?.2:.62;
    let power=hands.length?hands.length===2?1.2:.62:0;
    let legs=0; for(const l of feet) legs+=solid(l)*clamp((hp.y-limbs[l].y+.4)/.3,0,1);
    push=hands.length?.32:Math.max(0,push-dt);   // without hands the legs give one jump, then you peel off the wall
    if(!hands.length&&push<=0){for(const l of feet) lose(limbs[l],'peel'); feet=[]; legs=0;}
    if(!hands.length) legs*=1.9;
    power+=legs;

    // Where the body wants to be.
    if((hands.length||feet.length)&&!g.over){
      const mean=(ls,k)=>ls.reduce((s,l)=>s+limbs[l].grip[k],0)/ls.length;
      const hx=hands.length?mean(hands,'x'):mean(feet,'x'), fx=feet.length?mean(feet,'x'):hx;
      const tall=feet.length?Math.max(...feet.map(l=>limbs[l].grip.y))+LEG+TORSO-.1:Infinity;
      let tx=hx*.55+fx*.45, ty=hands.length?Math.min(mean(hands,'y')-.45,tall):c.y+.4;
      const reaches=[];
      for(const m of limbs) if(m.held&&m.target){
        const t=m.target.hold||m.target;
        if(hand(m.l)){   // bring the shoulder within reach of the target
          const sx=c.x+side(m.l)*SHOULDER, d=len(t.x-sx,t.y-c.y)||1, k=Math.max(0,d-ARM*.84)/d;
          reaches.push([c.x+(t.x-sx)*k,Math.max(c.y+(t.y-c.y)*k,t.y-.62)]);
        }else{   // bring the hips over the foot, but leave the leg room to bend
          const d=len(t.x-hp.x,t.y-hp.y), k=d>LEG*.86?(d-LEG*.86)/d:0;
          reaches.push([c.x+(t.x-hp.x)*k,k?c.y+(t.y-hp.y)*k:Math.max(ty,t.y+TORSO+.32)]);
        }
      }
      if(reaches.length){   // the reach counts for three quarters, a comfortable position for the rest
        tx=tx*.25+reaches.reduce((s,r)=>s+r[0],0)/reaches.length*.75;
        ty=ty*.25+reaches.reduce((s,r)=>s+r[1],0)/reaches.length*.75;
      }
      tx+=Math.sin(g.time*2.1)*.008;   // nobody hangs perfectly still
      let ax=70*(tx-c.x)-6.5*vx, ay=70*(ty-c.y)-6.5*vy+G;
      const cap=power*G*1.25, a=len(ax,ay); if(a>cap){ax*=cap/a; ay*=cap/a;}
      // Load on the forearms: whatever the legs don't carry.
      const need=clamp(len(ax,ay)/G,.6,1.5), carried=Math.min(.86,legs*.72);
      for(const l of [0,1]) limbs[l].load=on(l)?Math.max(.06,need-carried)/hands.length:0;
      for(const p of b){p.fx=ax; p.fy=ay-G;}
      // Keep the hips under the chest, leaning towards the feet. On one arm the body swings freely.
      const firm=clamp(power-.3,.1,1), hx2=c.x*.7+fx*.3, e=clamp((hx2-hp.x)*60*firm-(hp.x-(b[2].px+b[3].px)/2)/dt*3*firm+vx*2*firm,-14,14);
      b[2].fx+=e; b[3].fx+=e; b[0].fx-=e*.5; b[1].fx-=e*.5;
    }else for(const p of b){p.fx=0; p.fy=-G;}

    const wet=c.y-.25<g.water.y;
    for(const p of b){
      if(p.y<g.water.y){p.fy+=G*.92; }
      const drag=p.y<g.water.y?.985:.9995, x=p.x, y=p.y;
      p.x+=(p.x-p.px)*drag+p.fx*dt*dt; p.y+=(p.y-p.py)*drag+p.fy*dt*dt; p.px=x; p.py=y;
    }
    for(const m of limbs){
      if(m.grip){const k=.25; m.px=m.x; m.py=m.y; m.x+=(m.grip.x-m.x)*k; m.y+=(m.grip.y-m.y)*k; continue;}
      let fx=0, fy=-G;
      if(m.held&&m.target){
        const t=m.target.hold||m.target, r=root(m.l), shake=hand(m.l)?(1-m.pump)*.05:0;
        const ex=t.x+Math.sin(g.time*9+m.l)*shake-m.x, ey=t.y+Math.cos(g.time*11)*shake-m.y;
        const mvx=(m.x-m.px)/dt, mvy=(m.y-m.py)/dt, k=95, d=13;
        fx=k*ex-d*mvx; fy=k*ey-d*mvy; const f=len(fx,fy); if(f>38){fx*=38/f; fy*=38/f;}
      }
      if(m.y<g.water.y) fy+=G*.9;
      const x=m.x, y=m.y, drag=m.held?1:.992;
      m.x+=(m.x-m.px)*drag+fx*dt*dt; m.y+=(m.y-m.py)*drag+fy*dt*dt; m.px=x; m.py=y;
    }

    for(let i=0;i<ITER;i++){
      for(const [p,q,d] of STIFF) pull(p,q,.5,.5,d,d);
      for(const m of limbs){
        const pinned=!!m.grip;
        pull(m,root(m.l),pinned?0:.85,pinned?1:.15,hand(m.l)?.14:.3,hand(m.l)?ARM:LEG);
      }
      for(const p of b) ground(p,.1); for(const m of limbs) if(!m.grip) ground(m,.03);
    }

    // Grips give way when they are stretched, tired or pecked.
    for(const m of limbs) if(m.grip){
      const s=dist(m.grip,root(m.l))/(hand(m.l)?ARM:LEG);
      m.stretch=s>1.03?(m.stretch||0)+dt*(s-1)*18:0;
      // A foot is pulled off when a hand keeps reaching higher than the leg allows.
      if(!hand(m.l)){m.tense=s>.98&&limbs.some(o=>hand(o.l)&&o.held&&!o.ready&&o.since>.9)?(m.tense||0)+dt:0; if(m.tense>.5){lose(m,'cut'); continue;}}
      if(m.stretch>(hand(m.l)?.5:.12)) {m.stretch=0; lose(m,'stretch');}
      else if(m.smear&&m.since>3.2) lose(m,'smear');
      else if(!hand(m.l)&&m.grip.y>hp.y+.45) lose(m,'stretch');
    }
    if(g.started&&!g.over) for(const m of limbs.slice(0,2)){
      if(m.grip){
        const small=clamp(1.5-m.hold.r*7,.65,1.35);
        m.pump-=dt*(m.load<.24?-.035:.125*(m.load-.12)*small);
      }else m.pump+=dt*.13;   // shake it out
      m.pump=clamp(m.pump,0,1);
      if(m.grip&&m.pump<=0){m.pump=.12; lose(m,'pump');}
    }
    for(const m of limbs){
      if(m.held){
        if(!m.target?.hold||m.since>.4&&!m.aim){const hold=m.target?.hold; if(!hold){m.target=pick(m);}}
        const was=m.ready; m.ready=!!m.target?.hold&&dist(m,m.target.hold)<m.target.hold.r+.06;
        if(m.ready&&!was) emit('ready',{limb:m.l});
      }else if(m.late>0&&!m.grip){m.late-=dt; if(nearest(m)) tryGrab(m);}
    }

    if(g.started&&!g.over){tide(dt); if(g.bird) pigeon(dt);}
    // How it ends.
    if(g.over) return;
    const height=Math.max(...[0,1].filter(on).map(l=>limbs[l].grip.y),0)-floor; g.best=Math.max(g.best||0,height);
    if(g.water.on&&c.y+.2<g.water.y) finish('water');
    else if(g.started&&!hands.length&&hp.y<floor+.32&&!wet) finish('fell');
    const atop=[0,1].every(l=>on(l)&&limbs[l].hold?.role==='finish');
    g.hold=atop?(g.hold||0)+dt:0;
    if(g.hold>.4) finish('top');
  }
  function finish(how){g.over=how; g.overAt=g.time; emit('over',{how}); if(how!=='top') for(const m of limbs){drop(m); m.held=false;}}
  function pull(p,q,kp,kq,min,max){
    const dx=q.x-p.x, dy=q.y-p.y, d=len(dx,dy)||1e-6, want=d>max?max:d<min?min:d; if(want===d) return;
    const e=(d-want)/d; p.x+=dx*e*kp; p.y+=dy*e*kp; q.x-=dx*e*kq; q.y-=dy*e*kq;
  }
  function ground(p,r){if(p.y<floor+r){const vx=p.x-p.px; p.y=floor+r; p.px=p.x-vx*.8; if(p.py>p.y) p.py=p.y;}}

  // Slow at first, and never far behind.
  function tide(dt){
    if(!g.water.on) return;
    const lowest=Math.min(...limbs.map(m=>m.y));
    const speed=g.time<12?.02:.042+Math.min(.02,g.time*.0001);
    g.water.y=Math.max(g.water.y+speed*dt,g.water.y+(lowest-3.2-g.water.y)*dt*.15);
  }
  // A pigeon lives in the rafters. It lands by a gripping hand and pecks. Reach near it to scare it off.
  function pigeon(dt){
    const p=g.bird; p.t+=dt;
    const fly=(x,y,v)=>{const d=len(x-p.x,y-p.y); if(d>.02){const s=Math.min(d,v*dt); p.dir=x>p.x?1:-1; p.x+=(x-p.x)/d*s; p.y+=(y-p.y)/d*s;} return d<.05;};
    if(p.state==='away'){
      p.wait-=dt; if(p.wait>0) return;
      const m=limbs[random()<.5?0:1]; if(!m.grip){p.wait=1; return;}
      const s=random()<.5?-1:1, c=chest();
      Object.assign(p,{state:'in',prey:m.l,x:c.x+s*3.2,y:c.y+2.2,t:0}); emit('bird');
    }else if(p.state==='in'||p.state==='peck'){
      const m=limbs[p.prey], sit=m.grip&&{x:m.grip.x+side(p.prey)*.13,y:m.grip.y+(m.hold?.r||.05)*.8+.05};
      const scared=limbs.some(o=>o.held&&hand(o.l)&&dist(o,p)<.3)||!sit;
      if(scared){Object.assign(p,{state:'out',t:0,goal:p.dir>0?1:-1}); emit('scared'); return;}
      if(p.state==='in'){if(fly(sit.x,sit.y,2.4)){p.state='peck'; p.t=0; p.pecks=0;}}
      else if(p.t>1.1){p.t=0; p.pecks++; m.pump=Math.max(0,m.pump-.16); emit('peck',{limb:p.prey}); if(p.pecks>=5) Object.assign(p,{state:'out',goal:1});}
    }else{fly(p.x+p.goal*3,p.y+2,3.4); if(p.t>2.5) Object.assign(p,{state:'away',wait:14+random()*12});}
  }

  let spare=0;
  g.update=dt=>{spare=Math.min(spare+dt,.1); while(spare>=DT){step(); spare-=DT;} const e=g.events; g.events=[]; return e;};
  g.chest=chest; g.hips=hips; g.pick=pick;

  // Hands on the start, feet on whatever is there.
  const put=(l,h)=>{const m=limbs[l]; m.x=m.px=h.x+(s0===s1&&hand(l)?side(l)*.05:0); m.y=m.py=h.y; attach(m,h); m.last=h;};
  put(LH,s0); put(RH,s1);
  for(let i=0;i<90;i++) step();   // settle before the first frame
  for(const l of [LF,RF]){const m=limbs[l], t=pick(m); if(t.hold) put(l,t.hold); else{m.x=m.px=t.x; m.y=m.py=t.y; attach(m,null);}}
  for(let i=0;i<90;i++){step(); for(const l of [LF,RF]) limbs[l].since=0;}
  g.time=0; g.events=[]; g.best=0; for(const m of limbs) m.pump=1;
  return g;
}

// How tall the climber is on the photo, in photo widths, unless you set it yourself: about a third of the photo,
// and tall enough that the biggest gap can be reached.
function climberSize(holds,aspect){
  return clamp(Math.max(aspect*.34,bottleneck(holds)/.56),.12,aspect*.75);
}
return {create,bottleneck,climberSize,ARM,LEG,TORSO,SHOULDER,HIP,TALL:1.75,LH,RH,LF,RF};
})();
if(typeof module!=='undefined') module.exports=Game;
