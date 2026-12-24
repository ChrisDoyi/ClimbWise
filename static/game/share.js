// Sends a climb to a friend as one web page file: the game, the photo, the holds and your best run to beat.
// Nothing is uploaded: the phone's own share sheet sends the file. The same file can be opened in the Climb tab as well.
// What a climb carries when it came from a friend is `rival`: {name,time,height,d,skin,shirt,head?}, d being a run (see play.js).
const Share=(()=>{
const PARTS=['engine','draw','me','play','share'];   // what the page needs of the game
const num=(v,lo,hi)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):null, words=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const hex=(v,or)=>/^#[0-9a-f]{6}$/i.test(v)?v:or, png=v=>typeof v==='string'&&/^data:image\/png;base64,[\w+/=]+$/.test(v)?v:undefined;
const PHOTO=/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/;
const time=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// Only what the friend needs. Your face goes along only if you say so.
function pack(climb,{name,me=null,face=false}){
  const g=climb.ghost, best=climb.best||{};
  return {v:1,name:climb.name,grade:climb.grade||'',photo:climb.photo,aspect:climb.aspect,size:climb.size,holds:climb.holds.map(({x,y,r,role,poly})=>({x,y,r,role,poly})),
    rival:{name:words(name,24)||'Your friend',time:g?.time??best.time,height:g?.height??best.height,d:g?.d,skin:face?me?.skin:undefined,shirt:me?.shirt,head:face?me?.head:undefined}};
}
// A file from someone else: take only what has the right shape. Null if it isn't a climb.
function clean(w){
  if(!w||w.v!==1||!PHOTO.test(w.photo||'')||!Array.isArray(w.holds)||w.holds.length>300) return null;
  const aspect=num(w.aspect,.2,6), size=num(w.size,.01,6);
  const holds=w.holds.map(h=>({x:num(h?.x,0,1),y:num(h?.y,0,aspect),r:num(h?.r,.002,.4),role:['start','finish','foot'].includes(h?.role)?h.role:'hand',
    ...(Array.isArray(h?.poly)&&h.poly.length>2&&h.poly.length<=400&&h.poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))&&{poly:h.poly})}));
  if(!aspect||!size||holds.length<2||holds.some(h=>h.x===null||h.y===null||h.r===null)||!holds.some(h=>h.role==='finish')||!holds.some(h=>h.role==='start')) return null;
  const r=w.rival||{}, d=Array.isArray(r.d)&&r.d.length>=16&&r.d.length%16===0&&r.d.length<=16*2000&&r.d.every(v=>Number.isInteger(v)&&Math.abs(v)<1e5)?r.d:undefined;
  return {name:words(w.name,60)||"A friend's climb",grade:words(w.grade,10),photo:w.photo,aspect,size,holds,
    rival:{name:words(r.name,24)||'Your friend',time:num(r.time,.1,36e3)??undefined,height:num(r.height,0,200)??0,d,skin:hex(r.skin,'#8fa6bd'),shirt:hex(r.shirt,'#3b6ea8'),head:png(r.head)}};
}
const html=t=>String(t).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const goal=r=>r.time?`${r.name} topped it in ${time(r.time)}.`:r.height?`${r.name} got to ${r.height.toFixed(1)} m.`:`${r.name} hasn't topped it yet.`;
// The page. The photo is an ordinary picture in it, so it shows even where the game can't run.
function page(wall,css,scripts){
  const {photo,...rest}=wall, safe=s=>s.replace(/<\/(script|style)/gi,'<\\/$1');
  return `<!DOCTYPE html>
<html lang="en" data-day="5"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${html(wall.name)}</title>
<style>${safe(css)}</style></head><body>
<main class="wall-page"><header class="top"><h1>Beat ${html(wall.rival.name)}</h1></header>
<div class="card deep"><span class="shot"><img id="wall-photo" alt="The climb" src="${html(photo)}"></span>
<h2>${html(wall.name)}${wall.grade?` <span class="chip">${html(wall.grade)}</span>`:''}</h2><p id="wall-goal">${html(goal(wall.rival))}</p>
<p id="wall-plain">To play, open this file in a browser on a computer or an Android phone.</p>
<button type="button" class="btn" id="wall-go" hidden>Climb it</button></div></main>
<script type="application/json" id="wall-data">${JSON.stringify(rest).replace(/</g,'\\u003c')}</script>
${scripts.map(s=>`<script>${safe(s)}</script>`).join('\n')}
<script>Share.host();</script>
</body></html>`;
}
function read(text){
  const data=/<script type="application\/json" id="wall-data">([^<]*)<\/script>/.exec(text), photo=/<img id="wall-photo"[^>]* src="([^"]*)"/.exec(text);
  try{return data&&photo?clean({...JSON.parse(data[1]),photo:photo[1].replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(n))}):null;}catch{return null;}
}
// What the end of a climb says about the two of you.
function verdict(rival,r){
  const by=Math.abs(r.time-rival.time).toFixed(1);
  if(r.topped) return rival.time?r.time<rival.time?`${time(r.time)}. You beat ${rival.name} by ${by} s!`:`${time(r.time)}. ${rival.name} was ${by} s faster.`:`${time(r.time)}. You beat ${rival.name}!`;
  return `You got to ${r.height.toFixed(1)} m. ${goal(rival)}`;
}
const beaten=(rival,best)=>!!best?.time&&(!rival.time||best.time<rival.time);

// ---------- in a browser
// The friend as a ghost to climb against. Without their face it has a plain head.
async function ghost(rival){
  if(!rival.d) return null;
  const plain=()=>{const {W,H,RX,RY,CX,CY}=Me.HEAD, c=Object.assign(document.createElement('canvas'),{width:W,height:H}), g=c.getContext('2d');
    g.fillStyle=rival.skin; g.beginPath(); g.ellipse(CX,CY,RX,RY,0,0,7); g.fill(); g.fillStyle='#2b2f45'; g.beginPath(); g.ellipse(CX,CY-RY*.1,RX*1.04,RY,0,Math.PI,0); g.quadraticCurveTo(CX,CY-RY*.55,CX-RX*1.04,CY-RY*.1); g.fill(); return c.toDataURL();};
  const as=head=>GameDraw.person({head,skin:rival.skin,shirt:rival.shirt});
  return {name:rival.name,run:rival,look:await (rival.head?as(rival.head).catch(()=>as(plain())):as(plain()))};
}
async function assets(){
  const text=async f=>{const r=await fetch(f); if(!r.ok) throw Error(f); return r.text();};
  const data=async f=>{const r=await fetch(f); if(!r.ok) throw Error(f); const b=await r.blob(); return new Promise((ok,no)=>{const x=new FileReader(); x.onload=()=>ok(x.result); x.onerror=no; x.readAsDataURL(b);});};
  let css=(await Promise.all(['app.css','game/game.css'].map(text))).join('\n').replaceAll('../wall/','wall/');
  for(const f of new Set([...css.matchAll(/url\(((?:wall|fonts)\/[^)]+)\)/g)].map(m=>m[1]))) css=css.replaceAll(`url(${f})`,/days|ring/.test(f)?'none':`url(${await data(f)})`);
  return [css,await Promise.all(PARTS.map(p=>text(`game/${p}.js`)))];
}
let dialog=null;
function ask(climb,me){
  if(!dialog){
    dialog=document.createElement('dialog'); dialog.id='share'; dialog.setAttribute('aria-labelledby','share-title');
    dialog.innerHTML=`<h2 id="share-title">Send this climb</h2><p class="muted">Your friend gets the photo, the holds and your best run to race.</p>
      <label for="share-name">Your name</label><input type="text" id="share-name" maxlength="24" autocomplete="off">
      <label class="tick"><input type="checkbox" id="share-face"> Show my face</label>
      <button type="button" class="btn" data-give>Send</button><button type="button" class="btn quiet" data-no>Cancel</button>
      <p class="muted">It plays on computers and Android phones.</p>`;
    document.body.append(dialog); dialog.querySelector('[data-no]').onclick=()=>dialog.close();
  }
  const q=s=>dialog.querySelector(s), send=q('[data-give]'); q('#share-name').value=store.get('shareName',''); q('#share-face').checked=false; send.disabled=false; dialog.showModal();
  const ready=assets().catch(()=>null);   // fetched now, so that tapping Send can open the share sheet at once
  send.onclick=async()=>{
    const name=q('#share-name').value; store.set('shareName',name.trim()); send.disabled=true;
    try{
      const parts=await ready; if(!parts) throw Error('offline');
      const wall=pack(climb,{name,me,face:q('#share-face').checked}), file=new File([page(wall,...parts)],`${climb.name.replace(/[^\p{L}\p{N} -]/gu,'').trim()||'Climb'}.html`,{type:'text/html'});
      if(navigator.canShare?.({files:[file]})) await navigator.share({files:[file],title:climb.name});
      else{const a=document.createElement('a'); a.href=URL.createObjectURL(file); a.download=file.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),6e4); toast('Saved to your downloads. Send that file to your friend.');}
      dialog.close();
    }catch(e){if(e.name!=='AbortError'){console.error(e); toast("That climb couldn't be sent.");}}
    send.disabled=false;
  };
}
// Runs in the page your friend opened. A browser may refuse a local file any storage, so the best time may only last until it closes.
async function host(){
  const wall=read(document.documentElement.outerHTML), go=document.getElementById('wall-go'); if(!wall) return;
  let best={}; document.getElementById('wall-plain').remove(); go.hidden=false;
  go.onclick=async()=>{
    go.disabled=true;
    try{
      const me=await Me.get()||await Me.ask(); if(!me) return;
      const image=new Image(); image.src=wall.photo; await image.decode(); await document.fonts?.load?.('20px Knewave').catch(()=>{});
      const {left}=GamePlay.play({climb:wall,image,you:await GameDraw.person(me),ghost:await ghost(wall.rival),onEnd:r=>{
        const old={...best}, first=!best.tries&&r.topped; best={tries:(best.tries||0)+1,height:Math.max(best.height||0,r.height),time:r.topped?Math.min(best.time||Infinity,r.time):best.time};
        document.getElementById('wall-goal').textContent=`${goal(wall.rival)} ${best.time?`Your best is ${time(best.time)}.`:`You got to ${best.height.toFixed(1)} m.`}`;
        return {...old,first,note:verdict(wall.rival,r)};
      }});
      await left;
    }finally{go.disabled=false;}
  };
}
return {pack,clean,page,read,verdict,beaten,goal,ghost,assets,ask,host};
})();
if(typeof module!=='undefined') module.exports=Share;
