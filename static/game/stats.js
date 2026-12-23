// Your real training makes the climber in the game stronger. Reads the training log and never writes to it.
// Each stat is worked out from the whole log every time, so nothing can get out of step, and rest days cost nothing.
const Stats=(()=>{
const LIST=[{id:'fingers',name:'Fingers',does:'Longer hangs'},{id:'power',name:'Power',does:'Faster, stronger reaches'},
  {id:'endurance',name:'Endurance',does:'Faster recovery'},{id:'control',name:'Control',does:'Steadier swings'}];
// What each kind of workout trains, a full workout being 1.
const TRAINS={fingers:{fingers:1},strength:{power:1},pe:{endurance:1,power:.5},endurance:{endurance:1},technique:{control:1},mobility:{control:.5},conditioning:{power:.5,control:.25}};
const CLIMBING={fingers:.5,power:.5,endurance:.5,control:.5};   // a climbing session you logged yourself
const FULL=15;                                               // minutes that count as a full workout: longer earns no more
const WEEK={fingers:2,power:3,endurance:3,control:3};           // the most a week can earn. Fingers need the most rest.
const LEVELS=10, SLOW=25;                                    // workouts it takes to get about two thirds of the way

const monday=date=>{const [y,m,d]=date.split('-').map(Number), t=new Date(Date.UTC(y,m-1,d)); t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7); return t.toISOString().slice(0,10);};
// Workouts earned per stat, at most one a day.
function earned(log,today){
  const days=new Map();
  for(const l of Array.isArray(log)?log:[]){
    if(!l||!/^\d{4}-\d\d-\d\d$/.test(l.date)||today&&l.date>today) continue;
    const day=days.get(l.date)||{}; days.set(l.date,day);
    const outing=!l.workoutId&&!l.parts?.length;
    for(const p of l.parts?.length?l.parts:[l]) for(const [id,k] of Object.entries(outing?CLIMBING:TRAINS[p.cat]||{})) day[id]=(day[id]||0)+k*Math.min(1,Math.max(0,+p.minutes||0)/FULL);
  }
  const weeks=new Map(), sum=Object.fromEntries(LIST.map(s=>[s.id,0]));
  for(const [date,day] of days){const k=monday(date), w=weeks.get(k)||{}; weeks.set(k,w); for(const id in day) w[id]=(w[id]||0)+Math.min(1,day[id]);}
  for(const w of weeks.values()) for(const id in w) sum[id]+=Math.min(WEEK[id],w[id]);
  return sum;
}
// From 0 to 1, quick at first and slower the stronger you get.
const strength=n=>1-Math.exp(-n/SLOW);
function from(log,today){
  const n=earned(log,today), out={}; for(const s of LIST) out[s.id]=strength(n[s.id]); return out;
}
// Level 1 to 10, and how far to the next.
const level=v=>Math.min(LEVELS,1+Math.floor(v*LEVELS+1e-9)), into=v=>level(v)===LEVELS?1:v*LEVELS+1-level(v);
return {LIST,LEVELS,from,level,into};
})();
if(typeof module!=='undefined') module.exports=Stats;
