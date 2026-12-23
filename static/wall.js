// A climbing wall in 3D that you can light by hand. WebGL 2, no library, works offline.
//
//   const wall=Wall.create(canvas,{holds:[{x,y,size,rot,type,color:'#ff6d52',lit:0..1,now:0|1}],fit:true});   // null without WebGL 2. No color: the day's
//   wall.repaint()   // after the page's --paint changed
//   wall.light(i,1)  wall.now(i)  wall.pop(i)  wall.puff(x,y)  wall.camera(x,y,{ms,from,done})
//   wall.set({holds})  wall.toCss(x,y)  wall.picture()  wall.destroy()
//
// Units: 1 from the middle to the left and right edge; y is up. With fit:true the camera steps back (cam.z)
// on a wide canvas, so that about the same height fits as on a phone. The wall plane never shifts on screen, only what sticks out
// of it does, so HTML labels placed with wall.toCss(x,y) stay on their holds.
// Hold types: 0 jug, 1 sloper, 2 crimp, 3 pinch, 4 pocket, 5 flake, 6 foot chip, 7 plywood volume.
//
// The holds are sculpted and path traced in Blender (tools/wall). Each is a grey 4x4 atlas in wall/*.webp
// with the hold lit from six sides and by the sky, plus its outline, normals, height, chalk and bolt.
// The shader mixes the six by where the lamp is, so shadows and bounce light are real but the light moves.
window.Wall=(()=>{
const MAX=14, SPAN=3.1/2;
const SHAPES=['jug','sloper','crimp','pinch','pocket','flake','chip','volume'];
const FOLDER=new URL('wall/',document.currentScript?.src||location.href).href;

const COMMON=`#version 300 es
precision highp float; precision highp int;
#define N ${MAX}
uniform vec2 R; uniform vec3 C,L; uniform float T,B; uniform vec4 H[N],K[N];
const vec3 WARM=vec3(1.,.86,.70), SKY=vec3(.42,.34,.78);
vec3 film(vec3 c){c*=1.05;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
float beam(vec3 p){ // a headlamp: a bright middle, a soft wide edge
 vec3 d=p-L; float r=length(d.xy)/B; return 1.05*exp(-r*r*1.2)+.34*exp(-r*.7);}
float hash(vec2 p);
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
`;
const QUAD=`#version 300 es
in vec2 a; out vec2 uv; void main(){uv=a;gl_Position=vec4(a,0.,1.);}`;
const WALL=COMMON+`
in vec2 uv; out vec4 o; uniform sampler2D A,S,D; uniform vec4 M[N]; uniform vec3 P;
const vec3 PURPLE=vec3(.094,.042,.128);   // the paint in wall/panel.webp
void main(){
 vec2 w=C.xy+uv*vec2(1.,R.y/R.x)*C.z, t=vec2(w.x,-w.y)/2.4;
 vec3 alb=pow(texture(A,t).rgb,vec3(2.2)), s=texture(S,t).rgb;
 alb+=(P-PURPLE)*clamp((alb.b-alb.g)/(PURPLE.b-PURPLE.g),0.,1.3);   // repaint what is purple; chalk, bolts and bare wood stay
 vec3 n=vec3(s.xy*2.-1.,0.); n.z=sqrt(max(1.-dot(n.xy,n.xy),.05));
 float shade=texture(D,uv*.5+.5).r, sky=texture(D,uv*.5+.5).g; shade*=shade; sky*=sky;
 vec3 p=vec3(w,0.), l=normalize(L-p), v=normalize(vec3(C.xy-w,3.2)), h=normalize(l+v);
 float b=beam(p);
 vec3 c=alb*(WARM*b*shade*max(dot(n,l),0.)*1.5+SKY*.34*sky*(.75+.25*n.y));
 c+=WARM*b*shade*pow(max(dot(n,h),0.),mix(10.,70.,s.z))*s.z*s.z*.55;
 for(int i=0;i<N;i++){ // light spilling from the holds that are lit, raking over the grain of the paint
  if(K[i].a<.004) continue;
  vec3 d=vec3(H[i].xy-w,H[i].z*.75); float r=length(d.xy)/H[i].z; vec3 g=normalize(d);
  float fall=1./(1.+r*r*1.1+r*r*r*.16);
  c+=K[i].rgb*K[i].a*fall*(alb*7.+.010)*max(dot(n,g),0.)*1.15*sky*sky*sky;
  c+=K[i].rgb*K[i].a*fall*pow(max(dot(n,normalize(g+v)),0.),24.)*s.z*.5;
 }
 for(int i=0;i<N;i++){ // a ring drawn in chalk round the hold that is next
  if(M[i].x<=0.) continue;
  vec2 q=(w-H[i].xy)/H[i].z; float a=atan(q.y,q.x), r=length(q);
  float line=abs(r-1.27-.035*sin(a*2.+1.)-.02*sin(a*5.)); if(line>.12) continue;
  float tooth=.55*noise(w*150.)+.30*noise(w*330.)+.25*noise(vec2(a*3.,r*30.)), edge=1.-smoothstep(.02,.095,line);
  c=mix(c,vec3(.95,.91,.93)*(.34+.5*b*shade+.25*M[i].x),smoothstep(.62,.30,tooth+.55-edge*.75)*min(M[i].x*1.3,1.)*.92);
 }
 c*=1.-.30*dot(uv,uv)*.5;
 o=vec4(film(c)+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`;
// One quad per hold. "tilt" leans it by its own height, so it moves like a solid thing when the view shifts.
const SPRITE=`#version 300 es
in vec2 a; out vec2 q; uniform vec2 R; uniform vec3 C; uniform vec4 I; uniform float F,G;
void main(){q=a*${SPAN.toFixed(3)}*G; float c=cos(I.w),s=sin(I.w); vec2 p=vec2(q.x*F,q.y); p=mat2(c,s,-s,c)*p*I.z+I.xy;
 gl_Position=vec4((p-C.xy)/C.z*vec2(1.,R.x/R.y),0.,1.);}`;
const TILE=`
in vec2 q; uniform sampler2D A; uniform vec4 I; uniform float F; uniform float W[6];
float tile(vec2 p,float k){ // tile k, counted along rows from the top left
 vec2 t=clamp(vec2(p.x,-p.y)/${(SPAN*2).toFixed(3)}+.5,.012,.988);
 return textureLod(A,(t+vec2(mod(k,4.),floor(k/4.)))*.25,lod).r;}
float lit(vec2 p,float k){float v=tile(p,k);return v*v*1.75;}
float lamps(vec2 p){float s=0.;for(int i=0;i<6;i++)if(W[i]>.004)s+=W[i]*lit(p,float(i));return s;}
`;
const SHADOW=COMMON.replace('precision highp int;','precision highp int; float lod;')+TILE+`
out vec4 o;
void main(){lod=1.; vec2 e=smoothstep(vec2(${SPAN.toFixed(3)}),vec2(${(SPAN-.12).toFixed(3)}),abs(q)); float k=e.x*e.y;
 o=vec4(sqrt(mix(1.,min(lamps(q),1.),k)),sqrt(mix(1.,min(lit(q,6.),1.),k)),0.,1.);}`;
const HOLD=COMMON.replace('precision highp int;','precision highp int; float lod;')+TILE+`
uniform vec2 E; uniform vec4 J; uniform vec3 Q; uniform sampler2D D; out vec4 o;
void main(){
 lod=max(log2(length(dFdx(q))*448./${(SPAN*2).toFixed(3)}),0.);
 // slide each point by its own height; the soft height keeps the outline smooth
 float sharp=lod; lod=max(lod,2.5); vec2 g=q; for(int i=0;i<3;i++) g=q-E*tile(g,10.); lod=sharp;
 float a=smoothstep(.35,.75,tile(g,7.)); if(a<.01) discard;
 float z=tile(g,10.), chalk=tile(g,11.)*smoothstep(.03,.16,z), metal=tile(g,12.), grain=tile(g,13.);
 vec2 m=vec2(tile(g,8.),tile(g,9.))*2.-1.; vec3 n=vec3(m,sqrt(max(1.-dot(m,m),.02)));
 float c0=cos(I.w),s0=sin(I.w); n.xy=mat2(c0,s0,-s0,c0)*vec2(n.x*F,n.y);
 vec2 w0=mat2(c0,s0,-s0,c0)*vec2(g.x*F,g.y)*I.z; vec3 p=vec3(I.xy+w0,z*I.z);
 float key=lamps(g), sky=lit(g,6.), on=J.a, wood=Q.x;
 vec3 l=normalize(L-p), v=normalize(vec3(C.xy-p.xy,3.2)), h=normalize(l+v);
 vec3 alb=J.rgb*(.80+.40*grain);
 if(wood>.5) alb=mix(J.rgb*.62,J.rgb*1.22,smoothstep(.34,.68,grain));
 else alb*=mix(.5,1.,on);
 alb=mix(alb,vec3(.80,.76,.78)*mix(.62,1.,on),clamp(chalk*.8,0.,.85));
 alb=mix(alb,vec3(.22,.21,.22),metal);
 float b=beam(p), vis=smoothstep(.05,.6,key);
 vec3 c=alb*(WARM*(b*mix(1.4,.85,on)*pow(key,1.5)+.13*on*pow(key,1.5))+SKY*.36*sky*sky);
 float gloss=mix(mix(18.,44.,on),60.,metal), ks=mix(.055,.9,metal)*(1.-.8*chalk)*(1.-.6*wood);
 float sp=pow(max(dot(n,h),0.),gloss), rim=pow(1.-max(n.z,0.),3.);
 c+=WARM*b*vis*ks*(sp*2.6+rim*.35)+SKY*rim*sky*.10;
 c+=J.rgb*on*((.03+.06*Q.y)*sky*sky+rim*.20+exp(-z*9.)*.08)*(1.-metal);
 for(int i=0;i<N;i++){ // coloured light from lit neighbours
  if(K[i].a<.004) continue; vec3 d=vec3(H[i].xy,.12)-p; float r=length(d); float away=smoothstep(I.z*1.2,I.z*2.,r); if(away<=0.) continue;
  c+=alb*K[i].rgb*K[i].a*max(dot(n,d/r),0.)*away*.10/(.04+r*r);
 }
 vec2 f=(gl_FragCoord.xy*2.-R)/R; c*=1.-.15*dot(f,f);
 c*=mix(.72,1.,Q.z);
 o=vec4(film(c)+(hash(gl_FragCoord.xy)-.5)/255.,1.)*a*min(1.,I.z*40.);
}`;
// Chalk dust hanging in the light, and the puff when a hold is hit.
const DUST=`#version 300 es
in vec4 a; out float f; uniform vec2 R; uniform vec3 C,L; uniform float T,B; uniform vec4 P;
void main(){vec2 p; float s;
 if(P.w<.5){ // drifting motes
  float w=C.z*1.1,h=C.z*R.y/R.x*1.1; p=vec2(mod(a.x*2.*w+T*(.012+.02*a.z)+.05*sin(T*.4+a.w*9.),2.*w)-w,mod(a.y*2.*h-T*(.01+.022*a.w)+.03*sin(T*.7+a.z*9.),2.*h)-h)+C.xy;
  float r=length(p-L.xy)/B; f=(.10+.5*a.z*a.z)*exp(-r*r*1.4); s=(.004+.011*a.w*a.w*a.w)*2.;
 }else{ // puff
  float t=P.z, g=a.x*6.283, k=1.-exp(-t*(3.5+3.*a.w)); p=P.xy+vec2(cos(g),sin(g)*.8)*(.05+.42*a.y*k)+vec2(.02*sin(t*5.+a.z*9.),-.16*t*t+.05*t);
  s=(.05+.20*a.z)*(.5+k); f=.20*(1.-smoothstep(.15,1.,t))*(.4+a.w);
 }
 gl_Position=vec4((p-C.xy)/C.z*vec2(1.,R.x/R.y),0.,1.); gl_PointSize=max(s/C.z*R.x*.5,1.);}`;
const DUSTF=`#version 300 es
precision mediump float; in float f; out vec4 o;
void main(){vec2 p=gl_PointCoord*2.-1.; float a=max(1.-dot(p,p),0.); o=vec4(vec3(1.,.95,.92),1.)*a*a*f;}`;

const still=matchMedia('(prefers-reduced-motion: reduce)');
const linear=hex=>[1,3,5].map(i=>Math.pow(parseInt(hex.slice(i,i+2),16)/255,2.2));
const spring=t=>t>=1?1:1-Math.exp(-6*t)*Math.cos(9*t);
const css=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rand=(x,y,k)=>{const s=Math.sin(x*127.1+y*311.7+k*74.7)*43758.5453; return s-Math.floor(s);};
const images={};
const load=name=>images[name]||=new Promise((ok,no)=>{const i=new Image(); i.src=FOLDER+name+'.webp'; i.decode().then(()=>ok(i),()=>{delete images[name]; no(Error('wall/'+name));});});

// What else is on the wall: volumes, foot chips and other people's routes, fixed per 0.8 unit cell.
const OTHERS=['#625b68','#3f3b44','#7d7680','#4b4651'];
function scenery(cam,h,holds,middle){   // middle: half the width of the page's column, kept clear for text
  const out=[], S=.8;
  for(let j=Math.floor((cam.y-h)/S)-1;j<=(cam.y+h)/S+1;j++) for(let i=Math.floor((cam.x-cam.z)/S)-1;i<=(cam.x+cam.z)/S+1;i++){
    const r=k=>rand(i,j,k), side=Math.abs(i*S+S/2)>middle+.35, pick=r(1);
    const x=(i+.2+.6*r(2))*S, y=(j+.2+.6*r(3))*S;
    const o=pick<(side?.20:.0)?{type:7,size:.36+.16*r(4),color:'#8a6238',wood:1}
      :pick<(side?.62:.30)&&side?{type:Math.floor(r(5)*6),size:.13+.09*r(4),color:OTHERS[Math.floor(r(6)*4)]}
      :pick<.5?{type:6,size:.05+.025*r(4),color:OTHERS[Math.floor(r(6)*4)]}:null;
    if(!o) continue;
    if(!side&&!holds.some(q=>y<q.y&&Math.hypot(q.x-x,q.y-y)<q.size+.34)) continue;   // small footholds only just below the route
    if(holds.some(q=>Math.hypot(q.x-x,q.y-y)<q.size*1.35+o.size*1.1+(o.wood?.05:0))||out.some(q=>Math.hypot(q.x-x,q.y-y)<(q.size+o.size)*1.05)) continue;
    out.push({x,y,rot:(r(7)-.5)*(o.wood?6:1.2),flip:r(8)<.5?-1:1,...o,rgb:linear(o.color)});
  }
  return out.sort((a,b)=>(b.wood||0)-(a.wood||0));
}

function create(canvas,opts){
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'low-power'});
  if(!gl) return null;
  const top=Math.min(devicePixelRatio||1,3);
  let G, raf=0, scale=Math.min(top,2.5), slow=16, last=0, wake=0, visible=true, dead=false, ready=false;
  let holds=[], decor=null, paint=null, cam={x:0,y:0,z:1}, move=null, puff=null, w=0, h=0;
  const eye={x:0,y:0,tx:.08,ty:.06}, lamp={x:-.2,y:.45,tx:-.2,ty:.45}; let touched=-1e9;

  function program(vs,fs){
    const p=gl.createProgram();
    for(const [t,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const s=gl.createShader(t); gl.shaderSource(s,src); gl.compileShader(s); gl.attachShader(p,s);}
    gl.bindAttribLocation(p,0,'a'); gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
      if(!gl.isContextLost()) console.warn('Wall shader:',gl.getProgramInfoLog(p),...gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)));
      return null;
    }
    const u={}; for(let i=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)-1;i>=0;i--){const n=gl.getActiveUniform(p,i).name.replace('[0]',''); u[n]=gl.getUniformLocation(p,n);}
    return {p,u};
  }
  function build(){
    G={wall:program(QUAD,WALL),shadow:program(SPRITE,SHADOW),hold:program(SPRITE,HOLD),dust:program(DUST,DUSTF),tex:{}};
    if(!G.wall||!G.shadow||!G.hold||!G.dust) return false;
    G.quad=gl.createVertexArray(); gl.bindVertexArray(G.quad); gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    G.dots=gl.createVertexArray(); gl.bindVertexArray(G.dots); gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,Float32Array.from({length:480},(_,i)=>rand(i,3,1)),gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
    G.shade=gl.createTexture(); G.fbo=gl.createFramebuffer(); G.sw=0;
    ready=false; gather();
    return true;
  }
  function texture(name,grey){
    return load(name).then(img=>{
      if(dead||!G||G.tex[name]) return;
      const t=gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,t);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texImage2D(gl.TEXTURE_2D,0,grey?gl.R8:gl.RGB8,grey?gl.RED:gl.RGB,gl.UNSIGNED_BYTE,img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      if(grey) gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LOD,4);
      const wide=gl.getExtension('EXT_texture_filter_anisotropic'); if(wide&&!grey) gl.texParameteri(gl.TEXTURE_2D,wide.TEXTURE_MAX_ANISOTROPY_EXT,2);
      G.tex[name]=t;
    });
  }
  // Show the scene once all of it is there, so holds don't pop in one by one as files arrive.
  function gather(){
    Promise.all([texture('panel'),texture('panel-n'),...SHAPES.map(s=>texture(s,true))]).then(()=>{
      if(dead||!G) return;
      ready=true; const now=performance.now(); holds.forEach(o=>o.born=now); canvas.style.opacity=1; kick();
    }).catch(err=>console.warn('Wall pictures:',err.message));
  }

  function set(o){
    holds=o.holds.slice(0,MAX).map((d,i)=>({rot:0,flip:1,size:.2,color:css('--accent'),lit:0,now:0,delay:i*90,...d,type:(d.type??i)%SHAPES.length,
      rgb:linear(d.color||css('--accent')),shown:0,born:performance.now(),popped:0}));
    repaint();
  }
  function repaint(){const to=linear(css('--paint')); paint={now:paint?.now||to,to}; decor=null; kick();}   // the wall is painted like the page
  function kick(ms=9000){wake=Math.max(wake,performance.now()+ms); if(!raf&&visible&&!dead&&!document.hidden) raf=requestAnimationFrame(frame);}
  const fit=()=>{w=canvas.clientWidth; h=canvas.clientHeight; cam.z=opts.fit?Math.max(1,1.18*w/(h||1)):1;};

  // How much of each baked light to mix, from where the lamp stands as seen from this hold.
  const mixOf=(o,lx,ly,lz)=>{
    const dx=lx-o.x, dy=ly-o.y, far=Math.min(1,.35+Math.hypot(dx,dy)/(lz*1.1)), W=new Float32Array(6).fill((1-far)/6);
    let a=Math.atan2(dy,dx)-o.rot; if(o.flip<0) a=Math.PI-a;
    a=((a/(Math.PI/3))%6+6)%6; const i=Math.floor(a), f=a-i, k=f*f*(3-2*f);
    W[i%6]+=far*(1-k); W[(i+1)%6]+=far*k; return W;
  };

  function frame(now,resting){
    raf=0; if(dead) return;
    const calm=still.matches; fit();
    if(!w||!h||!ready) return;
    // Phones that can't keep up get fewer pixels instead of a stutter.
    const dt=now-last; last=now;
    if(dt<200){slow=slow*.92+dt*.08; if(slow>24&&scale>1.3){scale=Math.max(1.3,scale*.85); slow=16;}}
    const s=resting===true?top:scale, X=Math.round(w*s), Y=Math.round(h*s);
    if(canvas.width!==X||canvas.height!==Y){canvas.width=X; canvas.height=Y;}
    if(!calm&&now-touched>2500){eye.tx=.15*Math.sin(now/2600); eye.ty=.09*Math.cos(now/3300); lamp.tx=.6*Math.sin(now/3400)*Math.min(cam.z,1.5); lamp.ty=.30+.42*Math.cos(now/2700);}
    const f=calm?1:Math.min(1,dt/170);
    for(const o of [eye,lamp]){o.x+=(o.tx-o.x)*f; o.y+=(o.ty-o.y)*f;}
    if(move){
      const t=calm?1:Math.min(1,(now-move.t0)/move.ms), k=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
      cam.x=move.a.x+(move.b.x-move.a.x)*k; cam.y=move.a.y+(move.b.y-move.a.y)*k; decor=null;
      if(t===1){const done=move.done; move=null; done?.();}
    }
    paint.now=paint.now.map((v,i)=>v+(paint.to[i]-v)*f);
    let busy=!!move||!!puff;
    const H=new Float32Array(MAX*4),K=new Float32Array(MAX*4),M=new Float32Array(MAX*4);
    holds.forEach((o,i)=>{
      const age=(now-o.born-o.delay)/750, grow=calm?1:age<=0?0:spring(age), hit=calm||!o.popped?0:Math.exp(-(now-o.popped)/160)*Math.sin((now-o.popped)/38)*.10;
      if(age<1.6) busy=true;
      o.shown+=(o.lit*(age>.4||calm?1:0)-o.shown)*(calm?1:Math.min(1,dt/160));
      o.drawn=o.size*Math.max(0,grow+hit); o.pulse=o.now*(calm?1:.7+.3*Math.sin(now/420))*(calm?1:Math.min(1,Math.max(0,age)));
      H.set([o.x,o.y,Math.max(o.size,.01),o.rot],i*4); K.set([...o.rgb,o.shown*Math.min(1,Math.max(0,grow))],i*4); M.set([o.pulse,0,0,0],i*4);
    });
    decor||=opts.plain?[]:scenery(cam,cam.z*h/w,holds,Math.min(1,640/w)*cam.z);
    const LX=cam.x+lamp.x, LY=cam.y+lamp.y, LZ=.95, B=.95*Math.pow(cam.z,.45);
    const hh=cam.z*h/w, all=[...decor.map(o=>({...o,drawn:o.size,shown:0})),...holds].filter(o=>o.drawn>.002&&Math.abs(o.y-cam.y)<hh+o.size*1.6&&Math.abs(o.x-cam.x)<cam.z+o.size*1.6);
    const use=(g)=>{gl.useProgram(g.p); const u=g.u;
      if(u.R) gl.uniform2f(u.R,X,Y); if(u.C) gl.uniform3f(u.C,cam.x,cam.y,cam.z); if(u.L) gl.uniform3f(u.L,LX,LY,LZ);
      if(u.P&&g===G.wall) gl.uniform3f(u.P,...paint.now); if(u.T) gl.uniform1f(u.T,now/1000); if(u.B) gl.uniform1f(u.B,B); if(u.H) gl.uniform4fv(u.H,H); if(u.K) gl.uniform4fv(u.K,K); if(u.M) gl.uniform4fv(u.M,M); return u;};
    const bind=(n,t,loc)=>{gl.activeTexture(gl.TEXTURE0+n); gl.bindTexture(gl.TEXTURE_2D,t); if(loc) gl.uniform1i(loc,n);};
    const sprite=(u,o)=>{bind(0,G.tex[SHAPES[o.type]],u.A); gl.uniform4f(u.I,o.x,o.y,o.drawn,o.rot); gl.uniform1f(u.F,o.flip<0?-1:1); gl.uniform1fv(u.W,mixOf(o,LX,LY,LZ));};

    // 1. shadows of everything, multiplied together at half size
    const sw=Math.ceil(X*.6), sh=Math.ceil(Y*.6);
    gl.bindVertexArray(G.quad);
    if(G.sw!==sw||G.sh!==sh){
      G.sw=sw; G.sh=sh; bind(0,G.shade); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,sw,sh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,k,v);
      gl.bindFramebuffer(gl.FRAMEBUFFER,G.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,G.shade,0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,G.fbo); gl.viewport(0,0,sw,sh); gl.clearColor(1,1,1,1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR,gl.ZERO);
    let u=use(G.shadow); gl.uniform1f(u.G,1);
    for(const o of all){sprite(u,o); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
    // 2. the wall
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,X,Y); gl.disable(gl.BLEND);
    u=use(G.wall); bind(0,G.tex.panel,u.A); bind(1,G.tex['panel-n'],u.S); bind(2,G.shade,u.D); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    // 3. the holds
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    u=use(G.hold); gl.uniform1f(u.G,.84);
    for(const o of all){
      sprite(u,o); gl.uniform4f(u.J,...o.rgb,o.shown); gl.uniform3f(u.Q,o.wood?1:0,o.pulse||0,o.wood||'lit' in o?1:0);
      let ex=eye.x+(cam.x-o.x)*.10, ey=eye.y+(cam.y-o.y)*.10; const c=Math.cos(o.rot), n=Math.sin(o.rot);
      [ex,ey]=[(c*ex+n*ey)*(o.flip<0?-1:1),-n*ex+c*ey]; gl.uniform2f(u.E,-ex*.42,-ey*.42);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    // 4. chalk in the air
    gl.bindVertexArray(G.dots); u=use(G.dust);
    if(!calm){gl.uniform4f(u.P,0,0,0,0); gl.drawArrays(gl.POINTS,0,70);}
    const age=puff?(now-puff.t0)/1300:1; if(age>=1) puff=null; else if(!calm){gl.uniform4f(u.P,puff.x,puff.y,age,1); gl.drawArrays(gl.POINTS,0,120);}

    // Rest after a while without touches, to save battery. The last frame is drawn at full resolution.
    if(!calm?(busy||now<wake):!!move) raf=requestAnimationFrame(frame);
    else if(resting!==true) frame(now,true);
  }

  const point=e=>{const r=canvas.getBoundingClientRect(); return [((e.clientX-r.left)/r.width*2-1)*cam.z,(r.height/2-(e.clientY-r.top))/r.width*2*cam.z];};
  const area=opts.area||canvas;
  const follow=e=>{const [x,y]=point(e); touched=performance.now(); lamp.tx=x; lamp.ty=y; eye.tx=-x/cam.z*.34; eye.ty=-y/cam.z*.26; kick();};
  area.addEventListener('pointermove',follow); area.addEventListener('pointerdown',follow);
  const seen=new IntersectionObserver(([e])=>{visible=e.isIntersecting; if(visible) kick();}); seen.observe(canvas);
  const sized=new ResizeObserver(()=>{decor=null; kick(200);}); sized.observe(canvas);
  const back=()=>{if(!document.hidden) kick();}; document.addEventListener('visibilitychange',back);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); cancelAnimationFrame(raf); raf=0; G=null; ready=false;});
  canvas.addEventListener('webglcontextrestored',()=>{if(!dead) build();});
  canvas.style.opacity=0; canvas.style.transition='opacity .5s';
  if(!build()){canvas.style.opacity=''; return null;}
  set(opts); fit();

  return {
    set, kick, repaint,
    light(i,lit){if(holds[i]){holds[i].lit=lit; kick();}},
    now(i){holds.forEach((o,j)=>o.now=j===i?1:0); kick();},
    pop(i){const o=holds[i]; if(!o) return; o.popped=performance.now(); this.puff(o.x,o.y);},
    picture(){   // a copy of the scene as it looks when every light has settled
      if(!G||!ready) return null;
      move=null; puff=null; holds.forEach(o=>{o.born=-1e9; o.popped=0; o.shown=o.lit;}); frame(performance.now(),true);
      const copy=Object.assign(document.createElement('canvas'),{width:canvas.width,height:canvas.height});
      copy.getContext('2d').drawImage(canvas,0,0); kick(); return copy;
    },
    puff(x,y){puff={x,y,t0:performance.now()}; kick();},
    camera(x,y,{ms=1200,from,done}={}){move={a:from||{x:cam.x,y:cam.y},b:{x,y},t0:performance.now(),ms,done}; if(from) Object.assign(cam,from); decor=null; kick(ms+4000);},
    toCss(x,y){fit(); const k=w/2/cam.z; return [w/2+(x-cam.x)*k,h/2-(y-cam.y)*k];},
    destroy(){dead=true; cancelAnimationFrame(raf); seen.disconnect(); sized.disconnect(); document.removeEventListener('visibilitychange',back);
      area.removeEventListener('pointermove',follow); area.removeEventListener('pointerdown',follow); gl.getExtension('WEBGL_lose_context')?.loseContext();},
  };
}
return {create,css};
})();
