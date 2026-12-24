// Draws the climbing game on a 2D canvas: the photo as the wall, the climber, who is you, the water and the pigeon.
const GameDraw=(()=>{
const INK='#1b0f1c', SHORTS='#2b2f45', PUMPED='#ff3b26';
const LIMB=['#ff6d52','#ffc62e','#2fd0b8','#a98bff'];   // left hand, right hand, left shoe, right shoe
const mix=(a,b,k)=>a+(b-a)*k;
const blend=(a,b,k)=>'#'+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),k)).toString(16).padStart(2,'0')).join('');

// What you unlocked in the weekly challenge (challenge.js). Colours first; the patterns are drawn on top in the shirt's,
// shoe's or bag's own frame, in metres.
const SHIRTS={'shirt-tiedye':'#ff5fa2','shirt-flannel':'#c8342c','shirt-bones':'#1c1a26'}, SHOES={'shoes-lime':'#b9ff3d','shoes-check':'#f4efe6','shoes-bunny':'#ffb3cf','shoes-gold':'#ffd24a'};
const BAGS={'bag-bear':'#9a6238','bag-melon':'#3fae4c','bag-spook':'#f3f0ff','bag-gold':'#ffd24a'};
const dot=(g,x,y,r,c)=>{g.fillStyle=c; g.beginPath(); g.arc(x,y,r,0,7); g.fill();};
const PATTERNS={   // the origin is the chest, y down
  'shirt-stripes'(g){g.fillStyle='#ffffffd0'; for(let y=-.09;y<.6;y+=.1) g.fillRect(-.3,y,.6,.045);},
  'shirt-tiedye'(g){['#ffd23f','#3ddc97','#38b6ff','#a56bff','#ff5fa2','#ffd23f'].forEach((c,i)=>dot(g,0,.17,.36-i*.06,c));},
  'shirt-flannel'(g){g.fillStyle='#1b0f1c88'; for(let x=-.27;x<.3;x+=.12) g.fillRect(x,-.2,.05,.9); for(let y=-.14;y<.7;y+=.12) g.fillRect(-.3,y,.6,.05); g.fillStyle='#ffe9b080'; for(let x=-.2;x<.3;x+=.12) g.fillRect(x,-.2,.008,.9);},
  'shirt-bones'(g){g.fillStyle='#f4efe6'; g.fillRect(-.013,-.02,.026,.5); g.lineWidth=.022; g.strokeStyle='#f4efe6'; g.lineCap='round'; for(let i=0;i<4;i++) for(const sd of [-1,1]){g.beginPath(); g.moveTo(0,.03+i*.07); g.quadraticCurveTo(sd*(.13-i*.012),.0+i*.07,sd*(.13-i*.014),.07+i*.07); g.stroke();}},
};

// Your head as a cut-out: the picture with an ink line around it, and a red one for when you are pumped.
async function person(me,wear={}){
  const i=new Image(); i.src=me.head; await i.decode();
  const pad=14, make=()=>{const c=Object.assign(document.createElement('canvas'),{width:i.width+pad*2,height:i.height+pad*2}); return [c,c.getContext('2d')];};
  const tint=color=>{const [c,g]=make(); g.drawImage(i,pad,pad); g.globalCompositeOperation='source-in'; g.fillStyle=color; g.fillRect(0,0,c.width,c.height); return c;};
  const ink=tint(INK), [head,g]=make(); for(let a=0;a<24;a++) g.drawImage(ink,Math.cos(a/24*Math.PI*2)*11,Math.sin(a/24*Math.PI*2)*11);
  g.drawImage(i,pad,pad);
  return {head,red:(()=>{const [c,k]=make(); k.drawImage(tint(PUMPED),0,0); return c;})(),skin:me.skin,shirt:SHIRTS[wear.shirt]||me.shirt,wear};
}

// The wall: outside the holds the picture is darker, so the route stands out.
function paintWall(image,climb){
  const k=Math.min(1,2048/Math.max(image.width,image.height)), W=Math.round(image.width*k), H=Math.round(image.height*k);
  const c=Object.assign(document.createElement('canvas'),{width:W,height:H}), g=c.getContext('2d');
  g.drawImage(image,0,0,W,H);
  if(climb.practice) return c;
  g.fillStyle='#150a18'; g.globalAlpha=.42; g.fillRect(0,0,W,H); g.globalAlpha=1;
  const shape=(h,grow)=>{
    g.beginPath();
    if(h.poly) h.poly.forEach(([x,y],i)=>{const dx=x-h.x, dy=y-h.y, d=Math.hypot(dx,dy)||1, s=(d+grow)/d; g[i?'lineTo':'moveTo']((h.x+dx*s)*W,(h.y+dy*s)*W);});
    else g.arc(h.x*W,h.y*W,(h.r+grow)*W,0,7);
    g.closePath();
  };
  for(const h of climb.holds){g.save(); shape(h,.004); g.clip(); g.drawImage(image,0,0,W,H); g.restore();}
  g.lineJoin='round';
  for(const h of climb.holds){shape(h,.006); g.strokeStyle='#fffc'; g.lineWidth=Math.max(1.5,W*.0022); g.setLineDash(h.role==='foot'?[W*.008,W*.008]:[]); g.stroke();}
  return c;
}

// Where the elbow or knee goes: two bones of length a and b between p and q, bent to one side by `bend` (-1 to 1).
function joint(p,q,a,b,bend){
  const dx=q.x-p.x, dy=q.y-p.y, d=Math.max(.001,Math.min(Math.hypot(dx,dy),a+b-.001));
  const u=(a*a-b*b+d*d)/(2*d), h=Math.sqrt(Math.max(0,a*a-u*u))*bend;
  return {x:p.x+dx/d*u-dy/d*h,y:p.y+dy/d*u+dx/d*h};
}

function create(canvas,{climb,wall,floor,mpw,paint,you}){
  const main=canvas.getContext('2d'), view={x:0,y:0,s:200,w:0,h:0,ready:false}, bits=[], calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const pose=()=>({bends:[0,0,0,0],turn:0,breath:0}), mine=pose();
  let g=main, faded=null, theirs=null;   // g is where things are drawn now. The ghost is drawn apart first, to fade it as a whole.
  const wallH=wall.height/wall.width*mpw;
  let shake=0, blink=0;
  const X=x=>view.w/2+(x-view.x)*view.s, Y=y=>view.mid-(y-view.y)*view.s;

  function resize(){
    const r=Math.min(2,devicePixelRatio||1), b=canvas.getBoundingClientRect();
    view.w=b.width; view.h=b.height; canvas.width=Math.round(b.width*r); canvas.height=Math.round(b.height*r); view.r=r;
  }
  function follow(game,dt,controls){
    const c=game.chest(), free=view.h-controls;   // the part of the screen above the buttons
    view.s=Math.min(free/3.4,view.w/1.9); view.mid=free*.56;
    const half=view.w/2/view.s, tx=mpw>half*2?Math.max(half,Math.min(mpw-half,c.x)):mpw/2;
    const ty=Math.max(c.y+.12,floor+free*.44/view.s-.35);
    const k=view.ready?1-Math.exp(-dt*3.2):1; view.x=mix(view.x,tx,k); view.y=mix(view.y,ty,k); view.ready=true;
  }

  // ---------- small bits: chalk, drops, feathers
  function burst(kind,x,y,n){for(let i=0;i<n&&bits.length<160;i++){const a=Math.random()*7, v=Math.random(); bits.push(
    kind==='chalk'?{kind,x,y,vx:Math.cos(a)*v*.5,vy:Math.sin(a)*v*.5+.1,g:-.3,t:0,life:.7+v*.4,r:.02+v*.035}
    :kind==='drop'?{kind,x:x+(v-.5)*.6,y,vx:Math.cos(a)*1.4*v,vy:1.5+v*2.2,g:-9,t:0,life:1,r:.012+v*.02}
    :{kind,x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v+.4,g:-.7,t:0,life:1.6,r:.03,a});}}
  function drawBits(dt){
    for(let i=bits.length;i--;){const b=bits[i]; b.t+=dt; if(b.t>b.life){bits.splice(i,1); continue;}
      b.vy+=b.g*dt; b.x+=b.vx*dt; b.y+=b.vy*dt; const fade=1-b.t/b.life; g.globalAlpha=b.kind==='chalk'?fade*.5:fade;
      g.fillStyle=b.kind==='drop'?'#a7f0ec':b.kind==='chalk'?'#fff':'#c9ccda'; g.beginPath();
      if(b.kind==='feather') g.ellipse(X(b.x),Y(b.y),b.r*view.s,b.r*.3*view.s,b.a+b.t*3,0,7); else g.arc(X(b.x),Y(b.y),b.r*view.s*(b.kind==='chalk'?1+b.t*2:1),0,7);
      g.fill();}
    g.globalAlpha=1;
  }

  // ---------- the climber. Every part is a path drawn twice: first fatter in ink, which leaves one outline around the whole body.
  function limbPath(p,q,a,b){   // a tapered capsule, in metres
    const ang=Math.atan2(Y(q.y)-Y(p.y),X(q.x)-X(p.x)); g.beginPath();
    g.arc(X(p.x),Y(p.y),a*view.s,ang+Math.PI/2,ang-Math.PI/2); g.arc(X(q.x),Y(q.y),b*view.s,ang-Math.PI/2,ang+Math.PI/2); g.closePath();
  }
  function climber(game,dt,pose=mine,look=you){
    const {bends}=pose, SKIN=look.skin, SHIRT=look.shirt, wear=look.wear||{};
    // A tired arm shakes, and the chest heaves.
    const worn=1-Math.min(game.limbs[0].pump,game.limbs[1].pump), trembling=m=>calm||!m.grip?0:Math.max(0,.45-m.pump)/.45;
    pose.breath+=dt*(1.6+worn*worn*8); const chestOut=Math.sin(pose.breath)*(.004+worn*.02), wobble=k=>Math.sin(pose.breath*1.7+performance.now()/k);
    const [sl,sr,hl,hr]=game.body, L=game.limbs, c=game.chest(), hp=game.hips(), s=view.s;
    const up={x:c.x-hp.x,y:c.y-hp.y}, ul=Math.hypot(up.x,up.y)||1; up.x/=ul; up.y/=ul; const rt={x:up.y,y:-up.x};
    const at=(o,u,r)=>({x:o.x+up.x*u+rt.x*r,y:o.y+up.y*u+rt.y*r});
    const parts=[];   // {path, fill, line}
    const add=(path,fill,line=.017,extra)=>parts.push({path,fill,line,extra});   // extra: drawn on top, inside the shape
    const frame=(o,angle,draw)=>()=>{g.translate(X(o.x),Y(o.y)); g.rotate(angle); g.scale(s,s); draw(g);};
    const roots=[sl,sr,hl,hr], J=[];
    for(const m of L){
      const arm=m.l<2, sd=m.l%2?1:-1, p=roots[m.l], a=arm?.35:.42, b=arm?.38:.46;
      // Elbows drop and point out, knees point up and out. The bend eases over, so a joint never flips in one frame.
      const e1=joint(p,m,a,b,1), e2=joint(p,m,a,b,-1), score=e=>arm?sd*(e.x-p.x)-(e.y-p.y)*.7:sd*(e.x-p.x)*1.2+(e.y-p.y)*.35;
      const want=score(e1)>score(e2)?1:-1; bends[m.l]=bends[m.l]?mix(bends[m.l],want,1-Math.exp(-dt*12)):want;
      J[m.l]=joint(p,m,a,b,bends[m.l]); J[m.l].y=Math.max(J[m.l].y,floor+.05);
      if(arm){const q=trembling(m); J[m.l].x+=wobble(9)*.022*q; J[m.l].y+=wobble(11)*.016*q;}
    }
    const leg=l=>{
      const m=L[l], k=J[l], sd=l%2?1:-1;
      add(()=>limbPath(k,m,.058,.034),SKIN); add(()=>limbPath(mid(k,m,.12),mid(k,m,.5),.05,.052),SKIN,0);
      add(()=>limbPath(roots[l],k,.092,.058),SKIN); add(()=>limbPath(roots[l],mid(roots[l],k,.62),.098,.084),SHORTS);
      // the shoe points at the hold, toes out
      const toe={x:m.x+sd*.045,y:m.y+(m.grip?.012:-.04)}, heel={x:m.x-sd*.045,y:m.y-.03};
      if(wear.shoes==='shoes-bunny') for(const e of [.35,.6]) add(()=>limbPath(mid(heel,toe,e),{x:mid(heel,toe,e).x-sd*.012,y:heel.y+.1},.012,.012),'#ffe3ee',.01);
      add(()=>limbPath(heel,toe,.04,.032),SHOES[wear.shoes]||LIMB[l],.017,wear.shoes==='shoes-check'&&frame(mid(heel,toe,.5),0,()=>{g.fillStyle=INK; for(let i=-4;i<4;i++) for(let j=-3;j<3;j++) if((i+j)%2) g.fillRect(i*.022,j*.022,.022,.022);})); add(()=>limbPath({x:heel.x,y:heel.y-.018},{x:toe.x,y:toe.y-.02},.013,.01),INK,0);
    };
    const armParts=l=>{
      const m=L[l], e=J[l], up1=mid(roots[l],e,.45), fore=blend(SKIN,PUMPED,.62*(1-m.pump)**1.5);
      add(()=>limbPath(roots[l],e,.058,.04),SKIN); add(()=>limbPath(mid(roots[l],e,.2),up1,.05,.054),SKIN,0);
      add(()=>limbPath(roots[l],mid(roots[l],e,.52),.068,.07),SHIRT);
      add(()=>limbPath(e,m,.045,.027),fore); add(()=>limbPath(mid(e,m,.15),mid(e,m,.42),.043,.043),fore,0);
      add(()=>limbPath(mid(e,m,.78),mid(e,m,.9),.034,.032),LIMB[l],.006);
      const w=mid(e,m,.94), open=!m.grip;   // fingers
      add(()=>limbPath(w,m,.034,.032),SKIN);
      const dx=m.x-w.x, dy=m.y-w.y, d=Math.hypot(dx,dy)||1;
      for(let f=-1;f<=1;f++) add(()=>limbPath(m,{x:m.x+dx/d*(open?.055:.022)-dy/d*f*(open?.032:.022),y:m.y+dy/d*(open?.055:.022)+dx/d*f*(open?.032:.022)},.014,.012),SKIN,open?.012:.006);
    };
    leg(0+2); leg(3);
    // the T-shirt
    const T=[at(c,.045,-.2),at(c,.075+chestOut*.6,-.07),at(c,.075+chestOut*.6,.07),at(c,.045,.2),at(c,-.17,.185+chestOut),at(hp,.12,.125),at(hp,-.04,.15),at(hp,-.04,-.15),at(hp,.12,-.125),at(c,-.17,-.185-chestOut)];
    const blob=pts=>()=>{const n=pts.length, q=pts.map(p=>[X(p.x),Y(p.y)]); g.beginPath(); g.moveTo((q[n-1][0]+q[0][0])/2,(q[n-1][1]+q[0][1])/2);
      q.forEach((p,i)=>{const o=q[(i+1)%n]; g.quadraticCurveTo(p[0],p[1],(p[0]+o[0])/2,(p[1]+o[1])/2);}); g.closePath();};
    add(()=>limbPath(at(hp,.02,-.06),at(hp,.02,.06),.105,.105),SHORTS);
    add(blob(T),SHIRT,.017,PATTERNS[wear.shirt]&&frame(c,Math.atan2(up.x,up.y),PATTERNS[wear.shirt]));
    const bag=at(hp,.0,-.165), sway=(hp.x-(game.body[2].px+game.body[3].px)/2)*4;
    armParts(0); armParts(1);
    // look up at the reaching hand, or up the wall
    const busy=L.find(m=>m.reach)||{x:c.x,y:c.y+1}; const turn=pose.turn=mix(pose.turn,Math.max(-1,Math.min(1,(busy.x-c.x)*1.6)),1-Math.exp(-dt*6));
    const head=at(c,.315+chestOut*.5,turn*.03);
    add(()=>limbPath(at(c,.05,0),at(c,.16,turn*.02),.052,.05),SKIN);
    for(const p of parts) if(p.line){p.path(); g.strokeStyle=INK; g.lineWidth=p.line*2*s; g.lineJoin='round'; g.stroke();}
    for(const p of parts){p.path(); g.fillStyle=p.fill; g.fill(); if(p.extra){g.save(); g.clip(); p.extra(); g.restore();}}

    // the collar, the folds under the arms and the chalk bag on the hip
    const line=(pts,w,col)=>{g.beginPath(); pts.forEach((p,i)=>g[i?'lineTo':'moveTo'](X(p.x),Y(p.y))); g.strokeStyle=col; g.lineWidth=w*s; g.lineCap='round'; g.stroke();};
    g.fillStyle=SKIN; blob([at(c,.09,-.075),at(c,.09,.075),at(c,.03,.05),at(c,.012,0),at(c,.03,-.05)])(); g.fill();
    for(const sd of [-1,1]) line([at(c,-.04,sd*.165),at(c,-.12,sd*.12)],.01,'#0003');
    line([at(hp,.05,-.09),at(hp,.03,.02),at(hp,.05,.1)],.008,'#0002');
    g.save(); g.translate(X(bag.x-sway),Y(bag.y)); g.fillStyle=INK; g.beginPath(); g.roundRect(-.058*s,-.05*s,.116*s,.135*s,.035*s); g.fill(); g.fillStyle=BAGS[wear.bag]||LIMB[1]; g.beginPath(); g.roundRect(-.043*s,-.03*s,.086*s,.1*s,.026*s); g.fill();
    if(wear.bag==='bag-bear'){dot(g,-.03*s,-.036*s,.018*s,BAGS[wear.bag]); dot(g,.03*s,-.036*s,.018*s,BAGS[wear.bag]); dot(g,0,.034*s,.02*s,'#e2b98a'); dot(g,0,.027*s,.008*s,INK);}
    if(wear.bag==='bag-melon'){g.fillStyle='#ff5a5f'; g.beginPath(); g.roundRect(-.033*s,-.022*s,.066*s,.08*s,.02*s); g.fill(); for(const [x,y] of [[-.015,.02],[.015,.02],[0,.042]]) dot(g,x*s,y*s,.005*s,INK);}
    if(wear.bag==='bag-bear'||wear.bag==='bag-spook') for(const x of [-.017,.017]) dot(g,x*s,.006*s,.0075*s,INK);
    if(wear.bag==='bag-spook') dot(g,0,.034*s,.011*s,INK);
    g.fillStyle='#fff'; g.beginPath(); g.ellipse(0,-.032*s,.042*s,.015*s,0,0,7); g.fill(); g.restore();
    // your head: big, tilting towards where you reach, red when an arm is nearly done
    const hw=.6*s, hh=hw*look.head.height/look.head.width, lean=Math.atan2(up.x,up.y)*.6+turn*.16;
    g.save(); g.translate(X(head.x),Y(head.y)+(worn>.6&&!calm?wobble(13)*.012*(worn-.6)*s:0)); g.rotate(lean); g.drawImage(look.head,-hw/2,-hh/2,hw,hh);
    if(worn>.3){g.globalAlpha=(worn-.3)*.55; g.drawImage(look.red,-hw/2,-hh/2,hw,hh);} g.restore();
    if(L.some(m=>m.l<2&&m.grip&&m.pump<.35)){blink+=dt; if(blink>.35){blink=0; bits.push({kind:'drop',x:head.x+(Math.random()-.5)*.24,y:head.y+.13,vx:(Math.random()-.5),vy:.9,g:-5,t:0,life:.6,r:.014});}}
  }
  const mid=(p,q,k)=>({x:mix(p.x,q.x,k),y:mix(p.y,q.y,k)});

  function ring(h,color,on,t){
    const x=X(h.x), y=Y(h.y), r=(h.r+.05)*view.s*(on?1:1.12+Math.sin(t*7)*.08);
    g.lineCap='round'; g.setLineDash(on?[]:[r*.42,r*.3]); g.lineDashOffset=-t*18;
    g.strokeStyle=INK; g.lineWidth=on?10:7; g.beginPath(); g.arc(x,y,r,0,7); g.stroke();
    g.strokeStyle=color; g.lineWidth=on?6:3.5; g.stroke(); g.setLineDash([]);
  }
  // An earlier climb going up beside you: the same body, see-through.
  function ghost(o,dt){
    faded||=Object.assign(document.createElement('canvas'),{width:canvas.width,height:canvas.height}); theirs||=pose();
    if(faded.width!==canvas.width||faded.height!==canvas.height) Object.assign(faded,{width:canvas.width,height:canvas.height});
    const y=Y(o.chest().y); if(y<-90||y>view.h+90) return offscreen(o,y);
    g=faded.getContext('2d'); g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,faded.width,faded.height); g.setTransform(view.r,0,0,view.r,0,0);
    climber(o,dt,theirs,o.look||you); g.setTransform(1,0,0,1,0,0); g.globalCompositeOperation='source-atop'; g.fillStyle='#bfe6ff80'; g.fillRect(0,0,faded.width,faded.height); g.globalCompositeOperation='source-over';
    g=main; g.save(); g.setTransform(1,0,0,1,0,0); g.globalAlpha=.42*o.show; g.drawImage(faded,0,0); g.restore();
  }
  function offscreen(o,y){   // how far ahead or behind it is
    const up=y<0, x=Math.max(60,Math.min(view.w-60,X(o.chest().x))), ty=up?view.safe+112:view.mid*1.62;
    g.globalAlpha=.85; g.font='400 16px Knewave, sans-serif'; g.textAlign='center'; g.fillStyle='#bfe6ff'; g.strokeStyle=INK; g.lineWidth=5; g.lineJoin='round';
    const text=`${o.name} ${up?'+':'−'}${Math.abs(o.chest().y-o.you).toFixed(1)} m`; g.strokeText(text,x,ty); g.fillText(text,x,ty); g.globalAlpha=1;
  }
  // How much is left in an arm, around the hand, because your thumb covers the button.
  function strength(m,t){
    if(m.pump>.97||!m.grip&&m.pump>.5) return;
    const x=X(m.x), y=Y(m.y), r=.1*view.s, low=m.pump<.3; g.lineCap='round';
    g.strokeStyle='#1b0f1ccc'; g.lineWidth=10; g.beginPath(); g.arc(x,y,r,0,7); g.stroke();
    g.strokeStyle=low?(Math.sin(t*20)>0?'#ff4b3a':'#ffb0a3'):LIMB[m.l]; g.lineWidth=6; g.beginPath(); g.arc(x,y,r,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(.02,m.pump)); g.stroke();
  }
  function pigeon(b,t){
    if(!b||b.state==='away') return;
    const s=view.s*.19, fly=b.state!=='peck', peck=!fly&&b.t>.85?1:0; g.save(); g.translate(X(b.x),Y(b.y)); g.scale((b.dir||1)*s,s); g.lineJoin='round';
    const wing=fly?Math.sin(t*26):-.15;
    const body=()=>{g.beginPath(); g.moveTo(-1.05,.12); g.quadraticCurveTo(-.4,-.5,.25,-.35); g.quadraticCurveTo(.75,-.1,.35,.3); g.quadraticCurveTo(-.2,.5,-.55,.2); g.closePath();};
    const head=()=>{g.beginPath(); g.arc(.55+peck*.18,-.52+peck*.55,.22,0,7);};
    g.strokeStyle=INK; g.lineWidth=.2; body(); g.stroke(); head(); g.stroke();
    if(!fly){g.strokeStyle='#ff7f6b'; g.lineWidth=.08; g.beginPath(); g.moveTo(-.05,.35); g.lineTo(-.05,.62); g.moveTo(.15,.33); g.lineTo(.15,.62); g.stroke();}
    g.fillStyle='#8d95ab'; body(); g.fill(); g.fillStyle='#4d8f86'; g.beginPath(); g.ellipse(.47+peck*.1,-.28+peck*.28,.2,.24,0,0,7); g.fill(); g.fillStyle='#69728c'; head(); g.fill();
    g.fillStyle='#ffb347'; g.beginPath(); g.moveTo(.74+peck*.18,-.58+peck*.55); g.lineTo(1.02+peck*.18,-.48+peck*.6); g.lineTo(.74+peck*.18,-.42+peck*.55); g.fill();
    g.fillStyle='#ff5a2b'; g.beginPath(); g.arc(.62+peck*.18,-.57+peck*.55,.06,0,7); g.fill();
    g.fillStyle='#c5cad8'; g.strokeStyle=INK; g.lineWidth=.07; g.beginPath(); g.moveTo(.2,-.12); g.quadraticCurveTo(-.3,-.35-wing*1.1,-.95,-.05-wing*.9); g.quadraticCurveTo(-.4,.3-wing*.1,.2,-.12); g.fill(); g.stroke();
    g.restore();
  }
  function water(y,t){
    if(Y(y)>view.h+30) return;
    for(const [off,amp,col] of [[.05,.022,'#1aa39d66'],[0,.03,'#0f7f8bb8']]){
      g.fillStyle=col; g.beginPath(); g.moveTo(0,view.h);
      for(let x=0;x<=view.w+12;x+=12){const wx=view.x+(x-view.w/2)/view.s; g.lineTo(x,Y(y+off+Math.sin(wx*5+t*1.7+off*40)*amp+Math.sin(wx*11-t*2.3)*amp*.4));}
      g.lineTo(view.w+12,view.h); g.fill();
    }
    g.strokeStyle='#d6fff8cc'; g.lineWidth=2.5; g.beginPath();
    for(let x=0;x<=view.w+12;x+=12){const wx=view.x+(x-view.w/2)/view.s, p=Y(y+Math.sin(wx*5+t*1.7)*.03+Math.sin(wx*11-t*2.3)*.012); g[x?'lineTo':'moveTo'](x,p);} g.stroke();
  }

  function frame(game,dt,controls,t,other){
    follow(game,dt,controls); shake=Math.max(0,shake-dt*3);
    g.setTransform(view.r,0,0,view.r,Math.sin(t*70)*shake*9*view.r,Math.cos(t*61)*shake*9*view.r);
    g.fillStyle=paint; g.fillRect(-20,-20,view.w+40,view.h+40); g.fillStyle='#150a1870'; g.fillRect(-20,-20,view.w+40,view.h+40);
    g.imageSmoothingQuality='high'; g.drawImage(wall,X(0),Y(floor+wallH),mpw*view.s,wallH*view.s);
    // the pads on the floor
    const fy=Y(floor); if(fy<view.h+20){g.fillStyle='#1f2f52'; g.fillRect(-20,fy,view.w+40,view.h); g.fillStyle='#2f4a80'; g.fillRect(-20,fy,view.w+40,.05*view.s); g.fillStyle='#0004'; g.fillRect(-20,fy+.05*view.s,view.w+40,4);}
    for(const m of game.limbs) if(m.reach&&m.target?.hold) ring(m.target.hold,LIMB[m.l],false,t);
    if(other) ghost(other,dt);
    climber(game,dt); if(game.started&&!game.over) for(const m of game.limbs.slice(0,2)) strength(m,t); pigeon(game.bird,t); drawBits(dt); if(game.water.on) water(game.water.y,t);
    // the top, when it is off screen
    const top=game.holds.find(h=>h.role==='finish'); if(top&&!game.over&&Y(top.y)<70){const x=Math.max(70,Math.min(view.w-70,X(top.x))); g.font='400 17px Knewave, sans-serif'; g.textAlign='center'; g.fillStyle='#fff'; g.strokeStyle=INK; g.lineWidth=5; g.lineJoin='round';
      const text=`Top ${Math.max(0,top.y-game.chest().y).toFixed(1)} m`, ty=view.safe+74; g.strokeText(text,x,ty); g.fillText(text,x,ty); g.beginPath(); g.moveTo(x-9,ty-20); g.lineTo(x,ty-31); g.lineTo(x+9,ty-20); g.closePath(); g.stroke(); g.fill();}
  }
  // Just the climber, for the preview.
  function still(game){
    const c=game.chest(); Object.assign(view,{s:view.h/2.4,x:c.x,y:c.y-.36,mid:view.h/2}); g.setTransform(view.r,0,0,view.r,0,0); g.clearRect(0,0,view.w,view.h); climber(game,1);
  }
  resize();
  return {frame,still,resize,burst,view,shake:v=>shake=v,toWorld:(x,y)=>({x:view.x+(x-view.w/2)/view.s,y:view.y+(view.mid-y)/view.s})};
}
async function portrait(canvas,me,wear){
  const you=await person(me,wear), game=Game.create({holds:[{x:-.36,y:2,r:.05,role:'start'},{x:.36,y:2,r:.05,role:'start'}],water:false,bird:false});
  create(canvas,{climb:{},wall:{width:1,height:1},floor:-9,mpw:1,paint:'#000',you}).still(game);
}
return {create,paintWall,person,portrait,LIMB};
})();
