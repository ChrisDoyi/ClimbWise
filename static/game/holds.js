// Finding the outline of a tapped hold by its colour, on the phone. Pure pixels in, points out.
const HoldFinder=(()=>{
// px: {data,width,height} like ImageData. x and y in pixels. Returns {x,y,r,poly} in photo widths, or null when no clear edge was found.
function outline(px,x,y){
  const {data,width:W,height:H}=px, R=Math.round(W*.13), x0=Math.round(x), y0=Math.round(y);
  const lab=i=>{const r=data[i],g=data[i+1],b=data[i+2]; return [.3*r+.59*g+.11*b,(r-g)*.75,(r+g)/2*.75-b*.75];};
  const seed=[[],[],[]];
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++){const u=x0+dx, v=y0+dy; if(u>=0&&v>=0&&u<W&&v<H) lab((v*W+u)*4).forEach((c,k)=>seed[k].push(c));}
  if(!seed[0].length) return null;
  const [L,A,B]=seed.map(s=>s.sort((a,b)=>a-b)[s.length>>1]), chroma=Math.hypot(A,B);
  const like=(i,tol)=>{const c=lab(i), dc=Math.hypot(c[1]-A,c[2]-B), dl=(c[0]-L)*(chroma>28?.3:.9); return Math.hypot(dc,dl)<tol;};
  // Grow from the tap. If it spills over the wall, try again with a stricter colour.
  for(const tol of [34,24,16,10]){
    const S=2*R+1, seen=new Uint8Array(S*S), stack=[[x0,y0]]; let n=0, sx=0, sy=0, spill=false; seen[R*S+R]=1;
    while(stack.length){
      const [u,v]=stack.pop(); n++; sx+=u; sy+=v;
      for(const [du,dv] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const a=u+du, b=v+dv, k=(b-y0+R)*S+a-x0+R;
        if(a<0||b<0||a>=W||b>=H) continue;
        if(Math.abs(a-x0)>=R||Math.abs(b-y0)>=R){spill=true; continue;}
        if(seen[k]||!like((b*W+a)*4,tol)) continue; seen[k]=1; stack.push([a,b]);
      }
    }
    if(spill||n>R*R*1.6) continue;
    if(n<W*W*.00012) return null;
    const cx=sx/n, cy=sy/n, poly=[];
    for(let i=0;i<28;i++){   // the farthest matching pixel in each direction
      const a=i/28*2*Math.PI, ca=Math.cos(a), sa=Math.sin(a); let far=2;
      for(let d=1;d<2*R;d++){const u=Math.round(cx+ca*d)-x0+R, v=Math.round(cy+sa*d)-y0+R; if(u<0||v<0||u>=S||v>=S) break; if(seen[v*S+u]) far=d;}
      poly.push([(cx+ca*far)/W,(cy+sa*far)/W]);
    }
    return {x:cx/W,y:cy/W,r:Math.sqrt(n/Math.PI)/W,poly};
  }
  return null;
}
return {outline};
})();
if(typeof module!=='undefined') module.exports=HoldFinder;
