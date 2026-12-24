// This week's challenge: one thing to train and one thing to do in the game. Doing both unlocks something to wear.
// No DOM, so tests can run it. The app keeps the state in localStorage: 'challenge' {week,train,game,reward,count,done}
// and 'gear' {own:[ids],wear:{shirt,shoes,bag}}. The training half is always counted from the log.
const Challenge=(()=>{
// Counted in days, and never more than two finger days: fingers need the rest.
const TRAIN=[
  {id:'any',text:'Train on 3 days',n:3},
  {id:'fingers',text:'Train fingers on 2 days',cats:['fingers'],n:2},
  {id:'mobility',text:'Do mobility on 2 days',cats:['mobility'],n:2},
  {id:'power',text:'Train strength on 2 days',cats:['strength','conditioning'],n:2},
  {id:'technique',text:'Do technique drills on 2 days',cats:['technique'],n:2},
  {id:'endurance',text:'Train endurance on 2 days',cats:['endurance','pe'],n:2}];
const GAME=[
  {id:'tops',text:'Top 3 climbs',n:3},
  {id:'metres',text:'Climb 40 m in all',n:40,unit:'m'},
  {id:'record',text:'Beat your ghost to the top',n:1},
  {id:'clean',text:'Top a climb without an arm giving out',n:1},
  {id:'photo',text:'Climb a wall you photographed this week',n:1}];
// Unlocked in this order.
const GEAR=[
  {id:'bag-bear',slot:'bag',name:'Bear chalk bag'},{id:'shoes-lime',slot:'shoes',name:'Lime shoes'},{id:'shirt-stripes',slot:'shirt',name:'Striped shirt'},
  {id:'bag-melon',slot:'bag',name:'Watermelon chalk bag'},{id:'shoes-check',slot:'shoes',name:'Checkered shoes'},{id:'shirt-tiedye',slot:'shirt',name:'Tie-dye shirt'},
  {id:'bag-spook',slot:'bag',name:'Ghost chalk bag'},{id:'shoes-bunny',slot:'shoes',name:'Bunny shoes'},{id:'shirt-flannel',slot:'shirt',name:'Flannel shirt'},
  {id:'bag-gold',slot:'bag',name:'Gold chalk bag'},{id:'shoes-gold',slot:'shoes',name:'Gold shoes'},{id:'shirt-bones',slot:'shirt',name:'Skeleton shirt'}];
const MINUTES=10;   // a shorter session doesn't count as a day

const utc=date=>{const [y,m,d]=date.split('-').map(Number); return Date.UTC(y,m-1,d)/864e5;};
const monday=date=>{const n=utc(date); return new Date((n-(n+3)%7)*864e5).toISOString().slice(0,10);};   // 1970-01-01 was a Thursday
const daysLeft=today=>7-(utc(today)-utc(monday(today)));
const find=(list,id)=>list.find(x=>x.id===id)||null;

// The state for today: last week's makes way for a new one. `easyFingers` skips finger weeks for people new to climbing.
function week(state,own,today,easyFingers){
  const key=monday(today); if(state?.week===key&&find(TRAIN,state.train)&&find(GAME,state.game)) return state;
  const n=utc(key)/7|0, list=easyFingers?TRAIN.filter(t=>t.id!=='fingers'):TRAIN;
  return {week:key,train:list[n%list.length].id,game:GAME[n%GAME.length].id,reward:GEAR.find(g=>!own.includes(g.id))?.id||null,count:0,done:false};
}
function trained(state,log){
  const t=find(TRAIN,state.train), end=utc(state.week)+7, days=new Map();
  for(const l of Array.isArray(log)?log:[]){
    if(!l||!/^\d{4}-\d\d-\d\d$/.test(l.date)||l.date<state.week||utc(l.date)>=end) continue;
    const parts=l.parts?.length?l.parts:[l], outing=!l.workoutId&&!l.parts?.length;   // a climbing session logged by hand is a training day, but of no one kind
    for(const p of parts) if(!t.cats?p.cat!=='warmup':!outing&&t.cats.includes(p.cat)) days.set(l.date,(days.get(l.date)||0)+Math.max(0,+p.minutes||0));
  }
  return Math.min(t.n,[...days.values()].filter(m=>m>=MINUTES).length);
}
// After a climb in the game: {topped,height,slips,record,photo}.
function played(state,r){
  const add={tops:r.topped?1:0,metres:Math.max(0,r.height||0),record:r.topped&&r.record?1:0,clean:r.topped&&!r.slips?1:0,photo:r.photo?1:0}[state.game]||0;
  return {...state,count:Math.min(find(GAME,state.game).n,state.count+add)};
}
const complete=(state,log)=>trained(state,log)>=find(TRAIN,state.train).n&&state.count>=find(GAME,state.game).n-1e-9;
return {TRAIN,GAME,GEAR,monday,daysLeft,week,trained,played,complete,goal:s=>({train:find(TRAIN,s.train),game:find(GAME,s.game),reward:find(GEAR,s.reward)}),gear:id=>find(GEAR,id)};
})();
if(typeof module!=='undefined') module.exports=Challenge;
