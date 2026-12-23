// The climber is you: takes one photo, cuts your head out of it and picks up your skin and shirt colours.
// Everything happens on this device. The result has its own IndexedDB, so it is in no backup and is never sent anywhere:
// {id:'me',head (PNG data URL, 260x360, the oval below in its middle),skin,shirt}.
const Me=(()=>{
const W=260, H=360, RX=92, RY=124, CX=W/2, CY=178, CORE=.74;   // the head picture, and the oval you fit your head in
let db=null, dialog=null, stream=null, answer=null;
const open=()=>db||=new Promise((ok,no)=>{
  const r=indexedDB.open('climbwise-me',1); r.onupgradeneeded=()=>r.result.createObjectStore('me',{keyPath:'id'}); r.onsuccess=()=>ok(r.result); r.onerror=()=>{db=null; no(r.error);};
});
async function run(mode,work){
  const s=(await open()).transaction('me',mode).objectStore('me'), r=work(s);
  return new Promise((ok,no)=>{s.transaction.oncomplete=()=>ok(r?.result); s.transaction.onerror=s.transaction.onabort=()=>no(s.transaction.error);});
}
let kept=null;   // still playable when the device won't store it
const get=async()=>{try{return await run('readonly',s=>s.get('me'))||kept;}catch{return kept;}};
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const hex=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const skinny=(r,g,b)=>{const y=.3*r+.59*g+.11*b, cr=(r-y)*.713+128, cb=(b-y)*.564+128; return y>35&&cr>134&&cr<180&&cb>75&&cb<130;};

// A first guess at where the head is: skin colour, from the top down to the chin. You can always move it.
function guess(image){
  const w=96, h=Math.round(w*image.height/image.width), c=canvas(w,h), g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(image,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data, seen=new Uint8Array(w*h); let best=[];
  for(let i=0;i<w*h;i++) if(!seen[i]){
    const blob=[], stack=[i]; seen[i]=1;
    while(stack.length){const k=stack.pop(); if(!skinny(d[k*4],d[k*4+1],d[k*4+2])) continue; blob.push(k);
      for(const n of [k-w,k+w,k%w?k-1:-1,k%w<w-1?k+1:-1]) if(n>=0&&n<w*h&&!seen[n]){seen[n]=1; stack.push(n);}}
    if(blob.length>best.length) best=blob;
  }
  const none={x:image.width/2,y:image.height*.42,rx:Math.min(image.width*.27,image.height*.2)};
  if(best.length<w*h*.015||best.length>w*h*.6) return none;
  const rows=new Map(); for(const k of best){const y=Math.floor(k/w), x=k%w, r=rows.get(y)||[x,x,0]; rows.set(y,[Math.min(r[0],x),Math.max(r[1],x),r[2]+1]);}
  const ys=[...rows.keys()].sort((a,b)=>a-b).filter(y=>rows.get(y)[2]>2), face=[]; let wide=0;
  for(const y of ys){if(y-ys[0]>wide*1.45+3) break; face.push(y); wide=Math.max(wide,rows.get(y)[2]);}   // stop at the chin, before the neck widens into shoulders
  if(wide<w*.08||wide>w*.75) return none;
  const mid=face.reduce((s,y)=>s+(rows.get(y)[0]+rows.get(y)[1])/2,0)/face.length, k=image.width/w, rx=wide*.56*k; return {x:mid*k,y:(ys[0]+wide*.42)*k,rx};   // the skin starts at the hairline
}

// Cuts the head out. The middle of the oval is you and the far edge is the background. In between, each pixel goes with
// the side whose colours it matches, so hair outside the oval stays and the wall behind you goes.
function cut(image,at){
  const s=RX/at.rx, c=canvas(W,H), g=c.getContext('2d',{willReadFrequently:true}); g.imageSmoothingQuality='high';
  g.setTransform(s,0,0,s,CX-at.x*s,CY-at.y*s); g.drawImage(image,0,0); g.resetTransform();
  const img=g.getImageData(0,0,W,H), d=img.data, n=W*H, oval=new Float32Array(n), bin=new Uint16Array(n);
  for(let i=0;i<n;i++){
    const x=(i%W-CX)/RX, y=(Math.floor(i/W)-CY)/RY; oval[i]=Math.hypot(x,y); bin[i]=(d[i*4]>>4)<<8|(d[i*4+1]>>4)<<4|d[i*4+2]>>4;
  }
  const below=i=>Math.floor(i/W)>CY+RY*.35, limit=i=>below(i)?1.03:1.34;
  let mine=new Float32Array(n); for(let i=0;i<n;i++) mine[i]=oval[i]<CORE?1:0;
  const blur=(a,r)=>{for(const [step,line,len] of [[1,W,W],[W,1,H]]){const out=new Float32Array(n); for(let j=0;j<n/len;j++){const o=j*line; let sum=0; const v=k=>a[o+Math.max(0,Math.min(len-1,k))*step];
    for(let k=-r;k<=r;k++) sum+=v(k); for(let k=0;k<len;k++){out[o+k*step]=sum/(2*r+1); sum+=v(k+r+1)-v(k-r);}} a=out;} return a;};
  for(let pass=0;pass<3;pass++){
    const you=new Float32Array(4096), wall=new Float32Array(4096); let ny=0, nw=0;
    for(let i=0;i<n;i++) if(d[i*4+3]){
      if(oval[i]<CORE||pass&&mine[i]>.6&&oval[i]<limit(i)){you[bin[i]]++; ny++;}
      else if(oval[i]>1.3&&!below(i)||pass&&mine[i]<.4&&!below(i)){wall[bin[i]]++; nw++;}
    }
    const near=(t,b)=>{let sum=0; const r=b>>8, gr=b>>4&15, bl=b&15; for(let p=-1;p<2;p++) for(let q=-1;q<2;q++) for(let u=-1;u<2;u++){const x=r+p, y=gr+q, z=bl+u; if(x>=0&&y>=0&&z>=0&&x<16&&y<16&&z<16) sum+=t[x<<8|y<<4|z]*(p||q||u?.35:1);} return sum;};
    const odds=new Map(), next=new Float32Array(n);
    for(let i=0;i<n;i++){
      if(!d[i*4+3]||oval[i]>=limit(i)) continue; if(oval[i]<CORE){next[i]=1; continue;}
      let o=odds.get(bin[i]); if(o===undefined){o=Math.log((near(you,bin[i])/ny+2e-4)/(near(wall,bin[i])/Math.max(1,nw)+2e-4)); odds.set(bin[i],o);}
      next[i]=1/(1+Math.exp(-(o*1.1+(1.04-oval[i])*7)));
    }
    mine=blur(next,3);
  }
  // Only what is attached to the face, with a soft edge.
  const keep=new Float32Array(n), stack=[CY*W+CX]; keep[stack[0]]=1;
  while(stack.length){const k=stack.pop(); for(const m of [k-1,k+1,k-W,k+W]) if(m>=0&&m<n&&!keep[m]&&mine[m]>.5){keep[m]=1; stack.push(m);}}
  let ring=0, held=0; for(let i=0;i<n;i++) if(oval[i]>CORE&&oval[i]<1){ring++; held+=keep[i];}
  const plain=held/ring<.45;   // the colours are too much alike: use the oval itself
  if(plain) for(let i=0;i<n;i++) keep[i]=oval[i]<1?1:0;
  const edge=blur(blur(keep,3),2);
  for(let i=0;i<n;i++) d[i*4+3]=Math.min(d[i*4+3],Math.max(0,Math.min(1,(edge[i]-.42)*4))*255);
  g.putImageData(img,0,0);
  return c;
}
// The middle colour of an area, by brightness, so a highlight or a pocket doesn't change it.
function colour(image,x,y,w,h,only){
  const c=canvas(24,24), g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(image,x,y,w,h,0,0,24,24);
  const d=g.getImageData(0,0,24,24).data, px=[]; for(let i=0;i<d.length;i+=4) if(d[i+3]>250&&(!only||only(d[i],d[i+1],d[i+2]))) px.push([d[i],d[i+1],d[i+2]]);
  if(px.length<60) return null;
  px.sort((a,b)=>a[0]+a[1]+a[2]-b[0]-b[1]-b[2]); const m=px.slice(px.length*.45,px.length*.45+px.length*.2+1); return hex([0,1,2].map(k=>m.reduce((s,p)=>s+p[k],0)/m.length));
}
function read(image,at){
  const {x,y,rx}=at, ry=rx*RY/RX, below=(a,b)=>{const top=y+ry*a, h=Math.min(image.height-1,y+ry*b)-top, l=Math.max(0,x-rx*.8); return h<4?null:colour(image,l,top,Math.min(image.width,x+rx*.8)-l,h);};
  return {id:'me',head:cut(image,at).toDataURL('image/png'),skin:colour(image,x-rx*.6,y-ry*.05,rx*1.2,ry*.5,skinny)||colour(image,x-rx*.6,y,rx*1.2,ry*.4)||'#d59468',
    shirt:below(1.5,2)||below(1.2,1.6)||below(1.02,1.3)||'#3b6ea8'};
}

// ---------- taking the photo
const phone=()=>matchMedia('(pointer:coarse)').matches;
const q=s=>dialog.querySelector(s);
function stage(name){dialog.dataset.stage=name; if(name!=='live') stopCamera();}
function stopCamera(){stream?.getTracks().forEach(t=>t.stop()); stream=null;}
async function camera(){
  try{
    const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:960}},audio:false});
    if(!dialog.open){s.getTracks().forEach(t=>t.stop()); return;}
    stage('live'); stream=s; q('video').srcObject=s; await q('video').play();
  }catch{q('.me-note').textContent="The camera isn't available here. Choose a photo of yourself."; stage('ask');}
}
let photo=null, at=null, mine=null, touched={};
function snap(){
  const v=q('video'); if(!v.videoWidth) return; const c=canvas(v.videoWidth,v.videoHeight), g=c.getContext('2d'); g.translate(c.width,0); g.scale(-1,1); g.drawImage(v,0,0);   // the mirror you saw
  use(c,{x:c.width/2,y:c.height*.44,rx:c.height*.44*.66*RX/RY});
}
async function file(e){
  const f=e.target.files[0]; e.target.value=''; if(!f) return; const url=URL.createObjectURL(f);
  try{
    const i=new Image(); i.src=url; await i.decode(); const k=Math.min(1,1400/Math.max(i.naturalWidth,i.naturalHeight)), c=canvas(Math.round(i.naturalWidth*k),Math.round(i.naturalHeight*k));
    c.getContext('2d').drawImage(i,0,0,c.width,c.height); use(c,guess(c));
  }catch{q('.me-note').textContent="That photo couldn't be opened. Try a JPEG.";}
  finally{URL.revokeObjectURL(url);}
}
function use(image,where){photo=image; at=where; touched={}; stage('fit'); q('.me-zoom').value=50; at.base=at.rx; show(); settle();}
// The photo behind the oval, in a square the width of the dialog.
const VIEW=300, OVAL=78;
function show(){
  const c=q('.me-fit canvas'), g=c.getContext('2d'), k=c.width/VIEW, s=OVAL/at.rx*k, cx=c.width/2, cy=c.height*.44;
  g.fillStyle='#150c1b'; g.fillRect(0,0,c.width,c.height); g.drawImage(photo,cx-at.x*s,cy-at.y*s,photo.width*s,photo.height*s);
  g.fillStyle='#0e061499'; g.beginPath(); g.rect(0,0,c.width,c.height); g.ellipse(cx,cy,OVAL*k,OVAL*RY/RX*k,0,0,7); g.fill('evenodd');
  g.strokeStyle='#fff'; g.lineWidth=3*k; g.setLineDash([9*k,7*k]); g.beginPath(); g.ellipse(cx,cy,OVAL*k,OVAL*RY/RX*k,0,0,7); g.stroke(); g.setLineDash([]);
}
let timer; const settle=()=>{clearTimeout(timer); timer=setTimeout(preview,120);};
async function preview(){
  if(!photo||!dialog.open) return;
  const m=read(photo,at); for(const k of ['skin','shirt']) if(touched[k]) m[k]=touched[k]; else q(`[name=${k}]`).value=m[k];
  mine=m; await GameDraw.portrait(q('.me-you'),m);
}
function build(){
  dialog=document.createElement('dialog'); dialog.id='me'; dialog.setAttribute('aria-labelledby','me-title');
  dialog.innerHTML=`<h2 id="me-title">You're the climber</h2>
   <div class="me-ask"><p class="me-note">Take a picture of yourself first. Get your face and shirt in it.</p>
    <button type="button" class="btn" data-shoot>Take photo</button><button type="button" class="btn secondary" data-choose>Choose photo</button>
    <p class="muted">The photo stays on this device.</p></div>
   <div class="me-live"><div class="me-video"><video playsinline muted></video><i></i></div><button type="button" class="btn" data-snap>Take it</button></div>
   <div class="me-fit"><canvas width="600" height="600" aria-label="Your photo. Drag it to fit your head in the oval."></canvas>
    <p class="hint">Fit your head in the oval. Drag, or use the slider.</p>
    <input type="range" class="me-zoom" min="0" max="100" aria-label="Photo size">
    <div class="me-row"><canvas class="me-you" width="280" height="340" aria-label="Your climber"></canvas>
     <div><label>Skin<input type="color" name="skin"></label><label>Shirt<input type="color" name="shirt"></label></div></div>
    <button type="button" class="btn" data-done>That's me</button><button type="button" class="btn quiet" data-again>Take another</button></div>
   <button type="button" class="btn quiet" data-cancel>Not now</button>
   <input type="file" accept="image/*" capture="user" hidden><input type="file" accept="image/*" hidden>`;
  document.body.append(dialog);
  const [shoot,choose]=dialog.querySelectorAll('input[type=file]'); shoot.onchange=choose.onchange=file;
  q('[data-shoot]').onclick=()=>phone()||!navigator.mediaDevices?.getUserMedia?shoot.click():camera();
  q('[data-choose]').onclick=()=>choose.click(); q('[data-snap]').onclick=snap; q('[data-again]').onclick=()=>stage('ask'); q('[data-cancel]').onclick=()=>dialog.close();
  q('[data-done]').onclick=async()=>{
    clearTimeout(timer); await preview(); const m=mine; kept=m;
    try{await run('readwrite',s=>{s.put(m);});}catch{/* it lasts until the app closes */}
    answer=m; dialog.close();
  };
  for(const k of ['skin','shirt']) q(`[name=${k}]`).oninput=e=>{touched[k]=e.target.value; settle();};
  q('.me-zoom').oninput=e=>{at.rx=at.base*2**((50-e.target.value)/32); show(); settle();};
  const c=q('.me-fit canvas'), fingers=new Map();   // one finger moves the photo, two resize it
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId); fingers.set(e.pointerId,[e.clientX,e.clientY]);};
  c.onpointermove=e=>{
    const f=fingers.get(e.pointerId); if(!f) return; const others=[...fingers].filter(([id])=>id!==e.pointerId), far=p=>Math.hypot(p[0]-others[0][1][0],p[1]-others[0][1][1])||1;
    if(others.length){at.rx=Math.max(at.base/3,Math.min(at.base*3,at.rx*far(f)/far([e.clientX,e.clientY]))); q('.me-zoom').value=50-32*Math.log2(at.rx/at.base);}
    const k=VIEW/c.clientWidth*at.rx/OVAL/fingers.size; at.x=Math.max(0,Math.min(photo.width,at.x-(e.clientX-f[0])*k)); at.y=Math.max(0,Math.min(photo.height,at.y-(e.clientY-f[1])*k));
    fingers.set(e.pointerId,[e.clientX,e.clientY]); show(); settle();
  };
  c.onpointerup=c.onpointercancel=e=>fingers.delete(e.pointerId);
}
// Opens the dialog. Resolves to you, or null if you'd rather not.
function ask(){
  if(!dialog) build();
  answer=null; stage('ask'); q('.me-note').textContent='Take a picture of yourself first. Get your face and shirt in it.'; if(!dialog.open) dialog.showModal();
  return new Promise(done=>{dialog.onclose=()=>{clearTimeout(timer); stopCamera(); photo=null; done(answer);};});
}
const close=()=>{if(dialog?.open) dialog.close();};
return {get,ask,close,read,guess,HEAD:{W,H,RX,RY,CX,CY}};
})();
