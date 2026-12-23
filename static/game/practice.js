// The practice wall: a tall route on the app's own wall and holds, so there is something to climb before the first photo.
const PracticeWall=(()=>{
const W=1100, H=3500, UNIT=390;   // pixels, and pixels per metre
// x from the left and y from the floor, in metres
const ROUTE=[[1.2,1.45,0,'start'],[1.62,1.5,3,'start'],[1.05,1.98,1],[1.6,2.2,5],[1.18,2.6,2],[1.75,2.85,1],[2.2,3.2,3],[1.75,3.6,4],[2.15,4.0,6],
  [1.5,4.2,1],[1.0,4.45,3],[.62,4.9,5],[1.1,5.25,2],[.8,5.7,4],[1.4,5.95,0],[1.9,6.3,1],[1.45,6.7,6],[1.35,7.15,3,'finish'],
  [1.0,.5,0,'foot'],[1.42,.42,0,'foot'],[1.85,.62,0,'foot'],[1.4,.95,0,'foot'],[2.35,2.45,0,'foot'],[.55,3.7,0,'foot'],[2.3,5.1,0,'foot']];
const KINDS=[['chip',.13],['crimp',.26],['pinch',.2],['jug',.25],['flake',.24],['pocket',.24],['sloper',.27]];
const climb={id:'practice',name:'Practice wall',practice:true,aspect:H/W,size:1.75*UNIT/W,
  holds:ROUTE.map(([x,y,k,role])=>({x:x*UNIT/W,y:(H-y*UNIT)/W,r:KINDS[k][1]*.42*UNIT/W,role:role||'hand'}))};
const load=src=>new Promise((ok,no)=>{const i=new Image(); i.onload=()=>ok(i); i.onerror=no; i.src=src;});
async function picture(paint){
  const [grain,tape,...holds]=await Promise.all([load('wall/paint.webp'),load('wall/tape-label.webp'),...KINDS.map(([k])=>load(`wall/cut-${k}.webp`))]);
  const c=Object.assign(document.createElement('canvas'),{width:W,height:H}), g=c.getContext('2d');
  g.fillStyle=g.createPattern(grain,'repeat'); g.fillRect(0,0,W,H); g.globalCompositeOperation='hard-light'; g.globalAlpha=.8; g.fillStyle=paint; g.fillRect(0,0,W,H); g.globalAlpha=1; g.globalCompositeOperation='source-over';
  g.fillStyle='#0007'; for(let y=H-UNIT*1.22;y>0;y-=UNIT*1.22) g.fillRect(0,y,W,3); g.fillRect(W/2,0,3,H);
  for(let y=H-39;y>0;y-=78) for(let x=35;x<W;x+=78){g.fillStyle='#fff2'; g.beginPath(); g.arc(x,y+1,5,0,7); g.fill(); g.fillStyle='#0009'; g.beginPath(); g.arc(x,y,4,0,7); g.fill();}
  ROUTE.forEach(([x,y,k,role],i)=>{
    const im=holds[k], w=KINDS[k][1]*UNIT*1.12, h=w*im.height/im.width; g.save(); g.translate(x*UNIT,H-y*UNIT); g.rotate(Math.sin(i*4.1)*.3); g.drawImage(im,-w/2,-h/2,w,h); g.restore();
    if(role==='start'||role==='finish'){g.save(); g.translate(x*UNIT+(role==='finish'?0:x<1.4?-95:95),H-y*UNIT+(role==='finish'?-85:10)); g.rotate(-.06); g.drawImage(tape,-58,-20,116,40); g.fillStyle='#241a2c'; g.font='400 25px Knewave, sans-serif'; g.textAlign='center'; g.fillText(role==='finish'?'Top':'Start',0,9); g.restore();}
  });
  return c;
}
return {climb,picture};
})();
if(typeof module!=='undefined') module.exports=PracticeWall;
