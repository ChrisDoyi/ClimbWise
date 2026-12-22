// A real-time 3D climbing wall in one WebGL shader. No library, works offline.
//
//   const wall=Wall.create(canvas,{holds:[{x,y,size,rot,type,color:'#ff6d52',lit:0..1}]});   // null without WebGL
//   wall.light(i,1)  wall.pop(i)  wall.puff(x,y)  wall.camera(x,y,{ms,from})  wall.set({holds})  wall.destroy()
//
// Units: the canvas is 2 wide, so x runs -1..1; y is up, 0 in the middle of the camera's view.
// The wall plane never shifts on screen (only what sticks out of it does), so HTML labels
// placed with wall.toCss(x,y) stay on their holds.
// Hold types: 0 jug, 1 sloper, 2 crimp, 3 pinch, 4 pocket.
window.Wall=(()=>{
const MAX=14;
const VERT='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG=`precision highp float;
#define N ${MAX}
uniform vec2 R,E,L; uniform vec3 C; uniform vec4 H[N],K[N],M[N],P;
vec4 h; float ty,seed,lift;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){return .55*noise(p)+.3*noise(p*2.1+7.)+.15*noise(p*4.3+3.);}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float smin(float a,float b,float k){float t=max(k-abs(a-b),0.)/k;return min(a,b)-t*t*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
vec3 local(vec3 p){float c=cos(h.w),s=sin(h.w);p.xy-=h.xy;p.xy=mat2(c,-s,s,c)*p.xy;p.z-=lift;return p/h.z;}
float hold(vec3 p){
 p.xy+=.07*sin(p.yx*2.7+seed);
 if(ty<.5){ // jug: a deep scoop behind a fat lip
  float d=smin(ell(p-vec3(0,-.08,0),vec3(1.,.62,.44)),ell(p-vec3(0,.02,.34),vec3(.8,.3,.24)),.25);
  return smax(d,-ell(p-vec3(0,.42,.42),vec3(.66,.26,.4)),.12);}
 if(ty<1.5) return smin(ell(p,vec3(.95,.82,.5)),ell(p-vec3(.32,-.28,.1),vec3(.6,.5,.42)),.2);
 if(ty<2.5) return smax(ell(p,vec3(1.05,.42,.36)),p.y-.17+.25*p.z,.08);
 if(ty<3.5) return smax(ell(p,vec3(.56,1.,.56)),-ell(p-vec3(.62,.05,.45),vec3(.25,.62,.4)),.18);
 float d=ell(p,vec3(.95,.8,.52));
 return smax(smax(d,-ell(p-vec3(-.3,.16,.5),vec3(.21,.2,.4)),.09),-ell(p-vec3(.3,.16,.5),vec3(.21,.2,.4)),.09);
}
float volume(vec2 p){ // big bolted-on pyramids, one per 2.6 units of height
 float row=floor((p.y+1.3)/2.6),side=mod(row,2.)*2.-1.;
 p=vec2((p.x-.66*side)*side,mod(p.y+1.3,2.6)-1.3-.12);
 float a=.40-dot(p,vec2(.94,.34)),b=.34-dot(p,vec2(-.86,.5)),c=.36-dot(p,vec2(.1,-.995));
 return clamp(min(min(a,b),c)*.5,0.,.2);
}
float map(vec3 p){
 float w=(p.z-volume(p.xy))*.9;
 vec3 l=local(p);
 return dot(l.xy,l.xy)>2.4?min(w,.3*h.z+.02):min(w,hold(l)*h.z*.85);
}
void main(){
 vec2 uv=(gl_FragCoord.xy*2.-R)/R.x, w=C.xy+uv*C.z;
 vec3 ro=vec3(C.xy+E,3.1),rd=normalize(vec3(w,0.)-ro);
 // Only the nearest hold can matter to this pixel; the glow of every lit one does.
 float best=1e9; vec3 glow=vec3(0.); float used=0.,now=0.; vec4 col=vec4(0),m=vec4(0);
 h=vec4(9.,9.,1.,0.);
 for(int i=0;i<N;i++){
  if(H[i].z<=.001) continue;
  float d=length(w-H[i].xy),e=d/H[i].z;
  if(M[i].z>0.) now+=M[i].z*smoothstep(.045,.02,abs(e-1.24-.05*sin(M[i].w)));
  if(e<best){best=e;h=H[i];col=K[i];m=M[i];}
  glow+=K[i].rgb*K[i].a*(exp(-d*5.5)*.5+exp(-d*2.)*.05);
  used+=K[i].a*exp(-max(e-.8,0.)*1.5);
 }
 ty=m.x;seed=m.y;lift=volume(h.xy)*.8;
 float t=(.52-ro.z)/rd.z,d=0.; vec3 p;
 for(int i=0;i<34;i++){p=ro+rd*t;d=map(p);if(d<.0012)break;t+=d;}
 vec2 e=vec2(.0035,-.0035);
 vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
 vec3 q=local(p); float onHold=step(hold(q)*h.z*.85,(p.z-volume(p.xy))*.9);
 // surface
 vec3 alb; float rough,emit=0.;
 float grain=noise(p.xy*vec2(150.,150.));
 if(onHold>.5){
  float r=length(q.xy);
  alb=mix(vec3(.05,.028,.066),col.rgb,.05+.95*col.a);
  alb*=.86+.2*fbm(q.xy*9.+seed);
  float chalk=smoothstep(.5,.85,fbm(q.xy*5.+seed*2.))*smoothstep(.1,.6,n.y+.35)*(.2+.5*col.a);
  alb=mix(alb,vec3(.93,.9,.92),chalk*.4);
  if(ty<3.5){ // bolt
   float b=ty<.5?length(q.xy-vec2(0.,-.3)):r;
   alb=mix(alb,vec3(.22,.2,.25),smoothstep(.13,.115,b));
   alb=mix(alb,vec3(.03),smoothstep(.08,.065,b));
  }
  n=normalize(n+(vec3(grain,noise(p.yx*150.),.5)-.5)*.16);
  rough=26.; emit=col.a;
 }else{
  float board=fbm(vec2(p.x*3.,p.y*42.))*.5+fbm(p.xy*2.3)*.6;
  alb=vec3(.062,.018,.088)*(.7+.6*board)*(volume(p.xy)>.002?1.25:1.);
  vec2 g=abs(mod(p.xy+vec2(.15),vec2(.3))-.15); float bolt=length(g-vec2(0.));
  bolt=length(mod(p.xy+.15,.3)-.15);
  float flatWall=step(volume(p.xy),.001);
  alb=mix(alb,vec3(.2,.16,.23),smoothstep(.021,.017,bolt)*flatWall*.8);
  alb=mix(alb,vec3(.012),smoothstep(.014,.011,bolt)*flatWall);
  float seam=min(abs(mod(p.x+.6,1.2)-.6),abs(mod(p.y+.45,1.8)-.9)); alb*=mix(1.,smoothstep(.0,.007,seam)*.75+.25,flatWall);
  float smear=smoothstep(.5,.85,fbm(p.xy*vec2(6.,3.5)))*min(used,1.);
  alb=mix(alb,vec3(.8,.75,.82),smear*.22);
  n=normalize(n+(vec3(grain,noise(p.yx*150.),.5)-.5)*.1);
  rough=9.;
 }
 // light: a headlamp that follows the finger, a violet fill, and the lit holds themselves
 vec3 lp=vec3(L,.85),ld=lp-p; float ll=length(ld); ld/=ll;
 float sh=1.,s=.03;
 for(int i=0;i<13;i++){float c=map(p+n*.006+ld*s);sh=min(sh,9.*c/s);s+=clamp(c,.018,.09);if(sh<.02||s>.9)break;}
 sh=clamp(sh,0.,1.); sh=sh*sh*(3.-2.*sh);
 float ao=0.; for(int i=1;i<4;i++){float a=float(i)*.05;ao+=(a-map(p+n*a))*(1.4-.3*float(i));} ao=clamp(1.-ao*4.2,.12,1.);
 float dif=max(dot(n,ld),0.),att=2.7/(.35+ll*ll*1.25);
 vec3 hv=normalize(ld-rd); float sp=pow(max(dot(n,hv),0.),rough)*(onHold>.5?.5:.14);
 vec3 key=vec3(1.,.9,.8)*att*sh;
 vec3 c=alb*(key*dif+vec3(.26,.14,.50)*(.35+.65*max(dot(n,normalize(vec3(-.7,-.4,.6))),0.))*ao);
 c+=key*sp*(.4+.6*alb);
 c+=alb*emit*(.13+.15*m.z)*ao+col.rgb*emit*pow(1.-max(dot(n,-rd),0.),2.5)*.55;
 c+=(onHold>.5?.05:1.)*glow*(alb*7.+.02)*ao;
 c+=vec3(1.,.95,.97)*now*(1.-onHold)*(.55+.45*noise(p.xy*60.));   // chalk ring round the hold that is "now"
 if(P.w>0.){ // puff of chalk
  float a=P.z,r=length(w-P.xy),f=fbm((w-P.xy)*6.-vec2(0.,a*1.2)+P.x*9.);
  c=mix(c,vec3(.95,.92,.95),P.w*smoothstep(.12+a*.62,.0,r)*smoothstep(.25,.75,f)*pow(max(1.-a,0.),1.6));
 }
 c*=1.-.32*dot(uv/vec2(1.,max(R.y/R.x,1.)),uv/vec2(1.,max(R.y/R.x,1.)));
 c*=.66;
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
 c=pow(clamp(c,0.,1.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/200.;
 gl_FragColor=vec4(c,1.);
}`;

const still=matchMedia('(prefers-reduced-motion: reduce)');
const linear=hex=>[1,3,5].map(i=>Math.pow(parseInt(hex.slice(i,i+2),16)/255,2.2));
const ease=t=>1-Math.pow(1-t,3);
const spring=t=>t>=1?1:1-Math.exp(-6*t)*Math.cos(9*t);

function create(canvas,opts){
  const gl=canvas.getContext('webgl',{antialias:false,alpha:false,powerPreference:'low-power'});
  if(!gl) return null;
  let u, raf=0, scale=opts.scale||Math.min(devicePixelRatio||1,2)*.8, slow=0, last=0, wake=0, visible=true, dead=false;
  let holds=[], cam={x:0,y:0,z:1}, move=null, puff=null;
  const eye={x:0,y:0,tx:.12,ty:.1}, lamp={x:-.35,y:.7,tx:-.35,ty:.7}; let touched=0;

  function build(){
    const program=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,VERT],[gl.FRAGMENT_SHADER,FRAG]]){
      const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); gl.attachShader(program,s);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
      if(!gl.isContextLost()) console.warn('Wall shader:',gl.getProgramInfoLog(program),...gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)));
      return false;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(program,0,'a');
    gl.vertexAttribPointer(gl.getAttribLocation(program,'a'),2,gl.FLOAT,false,0,0);
    u=Object.fromEntries(['R','E','L','C','H','K','M','P'].map(n=>[n,gl.getUniformLocation(program,n)]));
    return true;
  }
  if(!build()) return null;

  function set(o){
    holds=o.holds.slice(0,MAX).map((h,i)=>({rot:0,type:i%5,size:.2,color:'#ff6d52',lit:0,now:0,delay:i*90,...h,
      rgb:linear(h.color||'#ff6d52'),shown:h.lit||0,born:performance.now(),popped:0}));
    kick();
  }
  function kick(ms=9000){wake=Math.max(wake,performance.now()+ms); if(!raf&&visible&&!dead&&!document.hidden) raf=requestAnimationFrame(frame);}

  function frame(now,resting){
    raf=0; if(dead) return;
    const calm=still.matches, w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w||!h) return;
    // Phones that can't keep up get fewer pixels instead of a stutter.
    cam.z=Math.max(1,1.1*w/h);   // on a wide screen, step back so the holds still fit
    const dt=now-last; last=now;
    if(dt<250){slow=slow*.9+dt*.1; if(slow>26&&scale>.6&&!opts.scale){scale*=.85; slow=16;}}
    const s=resting===true?Math.min(devicePixelRatio||1,3):scale, W=Math.round(w*s), T=Math.round(h*s);
    if(canvas.width!==W||canvas.height!==T){canvas.width=W; canvas.height=T;}
    gl.viewport(0,0,W,T);
    if(!calm&&now-touched>2500){eye.tx=.22*Math.sin(now/2600); eye.ty=.12*Math.cos(now/3300); lamp.tx=.55*Math.sin(now/3100); lamp.ty=.45+.3*Math.cos(now/2300);}
    const f=calm?1:Math.min(1,dt/160);
    for(const o of [eye,lamp]){o.x+=(o.tx-o.x)*f; o.y+=(o.ty-o.y)*f;}
    if(move){
      const t=calm?1:Math.min(1,(now-move.t0)/move.ms), k=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
      cam.x=move.a.x+(move.b.x-move.a.x)*k; cam.y=move.a.y+(move.b.y-move.a.y)*k;
      if(t===1){const done=move.done; move=null; done?.();}
    }
    const H=new Float32Array(MAX*4),K=new Float32Array(MAX*4),M=new Float32Array(MAX*4);
    let busy=!!move||!!puff;
    holds.forEach((o,i)=>{
      const age=(now-o.born-o.delay)/750, grow=calm?1:age<=0?0:spring(age);
      const kick2=calm||!o.popped?0:Math.exp(-(now-o.popped)/160)*Math.sin((now-o.popped)/38)*.16;
      if(age<1.2) busy=true;
      o.shown+=(o.lit*(age>0||calm?1:0)-o.shown)*(calm?1:Math.min(1,dt/140));
      H.set([o.x,o.y,o.size*Math.max(0,grow+kick2),o.rot],i*4);
      K.set([...o.rgb,o.shown],i*4);
      M.set([o.type,i*1.7+1,o.now*(calm?1:.75+.25*Math.sin(now/420)),calm?0:now/500],i*4);
    });
    gl.uniform2f(u.R,W,T); gl.uniform2f(u.E,eye.x,eye.y); gl.uniform2f(u.L,cam.x+lamp.x*(touched?cam.z:1),cam.y+lamp.y*Math.max(1,h/w)*(touched?Math.min(cam.z,1.6):1));
    gl.uniform3f(u.C,cam.x,cam.y,cam.z);
    gl.uniform4fv(u.H,H); gl.uniform4fv(u.K,K); gl.uniform4fv(u.M,M);
    const age=puff?(now-puff.t0)/1100:1; if(age>=1) puff=null;
    gl.uniform4f(u.P,puff?.x||0,puff?.y||0,age,puff&&!calm?1:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    // Rest after a while without touches, to save battery. The last frame is drawn at full resolution.
    if(!calm?(busy||now<wake):!!move) raf=requestAnimationFrame(frame);
    else if(resting!==true) frame(now,true);
  }

  const point=e=>{const r=canvas.getBoundingClientRect(); return [(e.clientX-r.left)/r.width*2-1,(r.height/2-(e.clientY-r.top))/r.width*2];};
  const area=opts.area||canvas;
  const follow=e=>{const [x,y]=point(e); touched=performance.now(); lamp.tx=x; lamp.ty=y/Math.max(1,canvas.clientHeight/canvas.clientWidth); eye.tx=-x*.5; eye.ty=-y*.35; kick();};
  area.addEventListener('pointermove',follow); area.addEventListener('pointerdown',follow);
  const seen=new IntersectionObserver(([e])=>{visible=e.isIntersecting; if(visible) kick();}); seen.observe(canvas);
  const sized=new ResizeObserver(()=>kick(200)); sized.observe(canvas);
  const shown=()=>{if(!document.hidden) kick();}; document.addEventListener('visibilitychange',shown);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); cancelAnimationFrame(raf); raf=0; u=null; dead=true;});
  canvas.addEventListener('webglcontextrestored',()=>{dead=!build(); kick();});
  set(opts);

  return {
    set, kick,
    light(i,lit){if(holds[i]){holds[i].lit=lit; kick();}},
    now(i){holds.forEach((h,j)=>h.now=j===i?1:0); kick();},
    pop(i){const h=holds[i]; if(!h) return; h.popped=performance.now(); this.puff(h.x,h.y);},
    puff(x,y){puff={x,y,t0:performance.now()}; kick();},
    camera(x,y,{ms=1200,from,done}={}){move={a:from||{x:cam.x,y:cam.y},b:{x,y},t0:performance.now(),ms,done}; if(from) Object.assign(cam,from); kick(ms+4000);},
    toCss(x,y){const w=canvas.clientWidth/2; cam.z=Math.max(1,1.1*canvas.clientWidth/(canvas.clientHeight||1)); return [w+(x-cam.x)/cam.z*w,canvas.clientHeight/2-(y-cam.y)/cam.z*w];},
    destroy(){dead=true; cancelAnimationFrame(raf); seen.disconnect(); sized.disconnect(); document.removeEventListener('visibilitychange',shown);
      area.removeEventListener('pointermove',follow); area.removeEventListener('pointerdown',follow); gl.getExtension('WEBGL_lose_context')?.loseContext();},
  };
}
return {create,COLORS:['#ff6d52','#ffc62e','#1fc0ab']};
})();
